import { createClient } from '@libsql/client';
import migrations from '../dist/server/migrations.js';

export async function migrate(client) {
  const journalExists=await client.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='studio_migrations'");
  if (journalExists.rows.length) {
    const applied=await client.execute('SELECT tag FROM studio_migrations');
    const tags=new Set(applied.rows.map(row=>row.tag));
    if (migrations.every(({tag})=>tags.has(tag))) return;
  }
  const transaction=await client.transaction('write');
  try {
    await transaction.execute('CREATE TABLE IF NOT EXISTS studio_migrations (tag TEXT PRIMARY KEY NOT NULL)');
    const applied=await transaction.execute('SELECT tag FROM studio_migrations');
    const tags=new Set(applied.rows.map(row=>row.tag));
    for (const {tag,statements} of migrations) {
      if (tags.has(tag)) continue;
      for (const sql of statements) await transaction.execute(sql);
      await transaction.execute({sql:'INSERT INTO studio_migrations (tag) VALUES (?)',args:[tag]});
    }
    await transaction.commit();
  } finally {
    transaction.close();
  }
}

export function workerDatabase(client) {
  return {
    batch:statements=>client.batch(statements,'write'),
    prepare(sql) {
      const bind=(...args)=>({
        first:async()=> (await client.execute({sql,args})).rows[0],
        all:async()=>({results:(await client.execute({sql,args})).rows}),
        run:async()=>({meta:{changes:(await client.execute({sql,args})).rowsAffected}}),
      });
      return {...bind(),bind};
    },
  };
}

let connection;
export function getDatabase(env) {
  if (!connection) {
    const client=createClient({url:env.TURSO_DATABASE_URL,authToken:env.TURSO_AUTH_TOKEN});
    connection=migrate(client).then(()=>workerDatabase(client)).catch(error=>{
      client.close();
      connection=undefined;
      throw error;
    });
  }
  return connection;
}
