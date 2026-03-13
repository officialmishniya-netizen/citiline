const { Pool } = require('pg');
require('dotenv').config();

let dbType = 'postgres';
let pool;
let sqliteDb;

if (process.env.DATABASE_URL) {
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
} else {
  dbType = 'sqlite';
  const Database = require('better-sqlite3');
  sqliteDb = new Database('citiline.db');
  console.log('Using local SQLite database for development');
}

// Wrapper for queries to support both PG and SQLite
const query = async (text, params) => {
  if (dbType === 'postgres') {
    return pool.query(text, params);
  } else {
    // Basic conversion for Postgres style $1, $2 to SQLite ?
    const sqliteText = text.replace(/\$\d+/g, '?');
    const statement = sqliteDb.prepare(sqliteText);
    if (text.trim().toUpperCase().startsWith('SELECT')) {
      const rows = statement.all(params || []);
      return { rows, count: rows.length };
    } else {
      const result = statement.run(params || []);
      return { rows: [], count: result.changes };
    }
  }
};

const initDb = async () => {
  try {
    if (dbType === 'postgres') await query('BEGIN');
    
    // Users Table
    await query(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY ${dbType === 'postgres' ? 'SERIAL' : 'AUTOINCREMENT'},
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Company Settings Table
    await query(`
      CREATE TABLE IF NOT EXISTS company_settings (
        id INTEGER PRIMARY KEY ${dbType === 'postgres' ? 'SERIAL' : 'AUTOINCREMENT'},
        name TEXT DEFAULT 'Citiline Advertising',
        address TEXT DEFAULT 'Office No. 10/B, Black Horse Plaza, Fazal-e-Haq Road, Blue Area, Islamabad',
        phone TEXT DEFAULT '051-2605859',
        email TEXT DEFAULT 'citilinead@gmail.com',
        ntn TEXT DEFAULT '1958264-1',
        gst_number TEXT DEFAULT '26-00-8442-250-73',
        bank_details TEXT DEFAULT 'Bank Al Falah A/C No. 5504 5000 284450',
        fbr_bearer_token TEXT,
        fbr_environment TEXT DEFAULT 'Sandbox',
        invoice_prefix TEXT DEFAULT 'INV',
        starting_invoice_number INTEGER DEFAULT 1,
        default_due_days INTEGER DEFAULT 7,
        default_gst_rate NUMERIC DEFAULT 18,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Customers Table
    await query(`
      CREATE TABLE IF NOT EXISTS customers (
        id INTEGER PRIMARY KEY ${dbType === 'postgres' ? 'SERIAL' : 'AUTOINCREMENT'},
        name TEXT NOT NULL,
        company_name TEXT,
        phone TEXT,
        mobile TEXT,
        email TEXT,
        ntn_cnic TEXT,
        customer_type TEXT DEFAULT 'Unregistered',
        province TEXT DEFAULT 'Islamabad',
        address TEXT,
        city TEXT,
        opening_balance NUMERIC DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Invoices Table
    await query(`
      CREATE TABLE IF NOT EXISTS invoices (
        id INTEGER PRIMARY KEY ${dbType === 'postgres' ? 'SERIAL' : 'AUTOINCREMENT'},
        invoice_number TEXT UNIQUE NOT NULL,
        customer_id INTEGER ${dbType === 'postgres' ? 'REFERENCES customers(id)' : ''},
        invoice_date DATE DEFAULT CURRENT_DATE,
        due_date DATE,
        sub_total NUMERIC DEFAULT 0,
        total_discount NUMERIC DEFAULT 0,
        total_gst NUMERIC DEFAULT 0,
        grand_total NUMERIC DEFAULT 0,
        payment_received NUMERIC DEFAULT 0,
        balance_due NUMERIC DEFAULT 0,
        payment_status TEXT DEFAULT 'Unpaid',
        fbr_status TEXT DEFAULT 'Pending',
        fbr_irn TEXT,
        fbr_qr_url TEXT,
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Invoice Items Table
    await query(`
      CREATE TABLE IF NOT EXISTS invoice_items (
        id INTEGER PRIMARY KEY ${dbType === 'postgres' ? 'SERIAL' : 'AUTOINCREMENT'},
        invoice_id INTEGER ${dbType === 'postgres' ? 'REFERENCES invoices(id) ON DELETE CASCADE' : ''},
        description TEXT,
        quantity NUMERIC DEFAULT 0,
        unit_price NUMERIC DEFAULT 0,
        discount NUMERIC DEFAULT 0,
        sale_value NUMERIC DEFAULT 0,
        gst_amount NUMERIC DEFAULT 0,
        total_with_gst NUMERIC DEFAULT 0
      )
    `);

    // Ledger Table
    await query(`
      CREATE TABLE IF NOT EXISTS ledger (
        id INTEGER PRIMARY KEY ${dbType === 'postgres' ? 'SERIAL' : 'AUTOINCREMENT'},
        customer_id INTEGER ${dbType === 'postgres' ? 'REFERENCES customers(id)' : ''},
        date DATE DEFAULT CURRENT_DATE,
        description TEXT,
        invoice_id INTEGER ${dbType === 'postgres' ? 'REFERENCES invoices(id) ON DELETE SET NULL' : ''},
        debit_amount NUMERIC DEFAULT 0,
        credit_amount NUMERIC DEFAULT 0,
        running_balance NUMERIC DEFAULT 0,
        transaction_type TEXT NOT NULL,
        reference_number TEXT,
        payment_method TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Insert default settings if not exists
    const res = await query('SELECT COUNT(*) as count FROM company_settings');
    if (parseInt(res.rows[0].count) === 0) {
      await query('INSERT INTO company_settings (name) VALUES ($1)', ['Citiline Advertising']);
    }

    if (dbType === 'postgres') await query('COMMIT');
    console.log('Database initialized successfully');
  } catch (e) {
    if (dbType === 'postgres') await query('ROLLBACK');
    console.error('Error initializing database:', e);
    throw e;
  }
};

module.exports = {
  pool,
  query,
  initDb,
  dbType
};
