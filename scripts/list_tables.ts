import 'dotenv/config';
import { query } from '../lib/db';
import fs from 'fs/promises';
import path from 'path';

async function test() {
    try {
        const res = await query("SELECT table_name, table_schema FROM information_schema.tables WHERE table_schema NOT IN ('information_schema', 'pg_catalog');");

        const tables = [];
        for (const row of res.rows) {
            const tableName = row.table_name;
            const schema = row.table_schema;
            const fullName = `"${schema}"."${tableName}"`;
            try {
                const countRes = await query(`SELECT COUNT(*) FROM ${fullName};`);
                tables.push({
                    schema,
                    table: tableName,
                    rows: parseInt(countRes.rows[0].count)
                });
            } catch (e) {
                tables.push({ schema, table: tableName, error: String(e) });
            }
        }

        await fs.writeFile('tables.json', JSON.stringify(tables, null, 2));
        console.log("Written to tables.json");

    } catch (e: any) {
        console.error("Error:", e);
    }
}

test();
