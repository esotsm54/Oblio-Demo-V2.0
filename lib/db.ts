import { Pool } from 'pg';

const pool = new Pool({
    host: process.env.HOST,
    port: parseInt(process.env.DB_PORT || '5432'),
    database: process.env.DB_NAME,
    user: process.env.USER,
    password: process.env.PASSWORD,
    ssl: {
        rejectUnauthorized: false // Required for some cloud providers like Supabase
    }
});

export const query = (text: string, params?: any[]) => {
    return pool.query(text, params);
};
