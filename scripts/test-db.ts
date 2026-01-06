import 'dotenv/config';
import { query } from '../lib/db';

async function test() {
    try {
        const res = await query("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'oblio_ledger' AND table_name = 'transactions';");
        console.log(JSON.stringify(res.rows, null, 2));
    } catch (e: any) {
        console.error("Error:", e);
    }
}

test();
