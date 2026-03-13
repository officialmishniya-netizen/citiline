const express = require('express');
const cors = require('cors');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const axios = require('axios');
const path = require('path');
require('dotenv').config();

const { pool, query, initDb } = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'citiline_secret',
  resave: false,
  saveUninitialized: false,
  cookie: { secure: process.env.NODE_ENV === 'production' }
}));

// Auth Middleware
const authenticate = (req, res, next) => {
  if (req.session.userId) {
    next();
  } else {
    res.status(401).json({ error: 'Unauthorized' });
  }
};

// --- AUTH API ---
app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const result = await query('SELECT * FROM users WHERE username = $1', [username]);
    if (result.rows.length > 0) {
      const user = result.rows[0];
      const match = await bcrypt.compare(password, user.password);
      if (match) {
        req.session.userId = user.id;
        return res.json({ success: true, user: { id: user.id, username: user.username } });
      }
    }
    res.status(401).json({ error: 'Invalid credentials' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

app.get('/api/auth/me', (req, res) => {
  if (req.session.userId) {
    res.json({ authenticated: true });
  } else {
    res.json({ authenticated: false });
  }
});

// --- SETTINGS API ---
app.get('/api/settings', authenticate, async (req, res) => {
  try {
    const result = await query('SELECT * FROM company_settings LIMIT 1');
    res.json(result.rows[0]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/settings', authenticate, async (req, res) => {
  const s = req.body;
  try {
    const query = `
      UPDATE company_settings 
      SET name=$1, address=$2, phone=$3, email=$4, ntn=$5, gst_number=$6, 
          bank_details=$7, fbr_bearer_token=$8, fbr_environment=$9, 
          invoice_prefix=$10, starting_invoice_number=$11, default_due_days=$12, 
          default_gst_rate=$13, updated_at=CURRENT_TIMESTAMP
      WHERE id=1 RETURNING *
    `;
    const result = await query(query, [
      s.name, s.address, s.phone, s.email, s.ntn, s.gst_number, 
      s.bank_details, s.fbr_bearer_token, s.fbr_environment, 
      s.invoice_prefix, s.starting_invoice_number, s.default_due_days, 
      s.default_gst_rate
    ]);
    res.json(result.rows[0]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- CUSTOMERS API ---
app.get('/api/customers', authenticate, async (req, res) => {
  try {
    const query = `
      SELECT c.*, 
             COALESCE((SELECT SUM(debit_amount - credit_amount) FROM ledger WHERE customer_id = c.id), 0) as balance,
             (SELECT COUNT(*) FROM invoices WHERE customer_id = c.id) as invoice_count,
             COALESCE((SELECT SUM(grand_total) FROM invoices WHERE customer_id = c.id), 0) as total_business
      FROM customers c
      ORDER BY c.name ASC
    `;
    const result = await query(query);
    res.json(result.rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/customers', authenticate, async (req, res) => {
  const c = req.body;
  try {
    await query('BEGIN');
    const insertQuery = `
      INSERT INTO customers (name, company_name, phone, mobile, email, ntn_cnic, customer_type, province, address, city, opening_balance)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *
    `;
    const result = await query(insertQuery, [
      c.name, c.company_name, c.phone, c.mobile, c.email, c.ntn_cnic, 
      c.customer_type, c.province, c.address, c.city, c.opening_balance || 0
    ]);
    
    const customer = result.rows[0];
    const ob = parseFloat(c.opening_balance || 0);
    
    // Create ledger entry for opening balance
    if (ob !== 0) {
      await query(`
        INSERT INTO ledger (customer_id, description, debit_amount, credit_amount, transaction_type, running_balance)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        customer.id, 'Opening Balance', 
        ob > 0 ? ob : 0, 
        ob < 0 ? Math.abs(ob) : 0, 
        'opening_balance', ob
      ]);
    }
    
    await query('COMMIT');
    res.json(customer);
  } catch (e) {
    await query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

app.get('/api/customers/:id/statement', authenticate, async (req, res) => {
  try {
    const result = await query(`
      SELECT * FROM ledger 
      WHERE customer_id = $1 
      ORDER BY date ASC, created_at ASC
    `, [req.params.id]);
    
    // Calculate running balance row by row
    let balance = 0;
    const statement = result.rows.map(row => {
      balance += parseFloat(row.debit_amount) - parseFloat(row.credit_amount);
      return { ...row, running_balance: balance };
    });
    
    res.json(statement);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- INVOICES API ---
app.get('/api/invoices', authenticate, async (req, res) => {
  try {
    const query = `
      SELECT i.*, c.name as customer_name, c.company_name as customer_company
      FROM invoices i
      JOIN customers c ON i.customer_id = c.id
      ORDER BY i.invoice_date DESC, i.invoice_number DESC
    `;
    const result = await query(query);
    res.json(result.rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/invoices/last-number', authenticate, async (req, res) => {
  try {
    const result = await query('SELECT invoice_number FROM invoices ORDER BY id DESC LIMIT 1');
    res.json(result.rows[0] || { invoice_number: null });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/invoices', authenticate, async (req, res) => {
  const { invoice, items } = req.body;
  try {
    await query('BEGIN');
    
    // 1. Insert Invoice
    const invQuery = `
      INSERT INTO invoices (
        invoice_number, customer_id, invoice_date, due_date, sub_total, 
        total_discount, total_gst, grand_total, payment_received, balance_due, 
        payment_status, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING *
    `;
    const invResult = await query(invQuery, [
      invoice.invoice_number, invoice.customer_id, invoice.invoice_date, invoice.due_date,
      invoice.sub_total, invoice.total_discount, invoice.total_gst, invoice.grand_total,
      invoice.payment_received, invoice.balance_due, 
      invoice.balance_due <= 0 ? 'Paid' : (invoice.payment_received > 0 ? 'Partial' : 'Unpaid'),
      invoice.notes
    ]);
    const newInvoice = invResult.rows[0];

    // 2. Insert Items
    for (const item of items) {
      if (!item.description) continue;
      await query(`
        INSERT INTO invoice_items (
          invoice_id, description, quantity, unit_price, discount, 
          sale_value, gst_amount, total_with_gst
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [
        newInvoice.id, item.description, item.quantity, item.unit_price, 
        item.discount, item.sale_value, item.gst_amount, item.total_with_gst
      ]);
    }

    // 3. Ledger Entry - Debit (Invoice Amount)
    await query(`
      INSERT INTO ledger (customer_id, date, description, invoice_id, debit_amount, transaction_type)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [
      newInvoice.customer_id, newInvoice.invoice_date, `Invoice #${newInvoice.invoice_number}`, 
      newInvoice.id, newInvoice.grand_total, 'invoice'
    ]);

    // 4. Ledger Entry - Credit (Payment Received)
    if (parseFloat(newInvoice.payment_received) > 0) {
      await query(`
        INSERT INTO ledger (customer_id, date, description, invoice_id, credit_amount, transaction_type)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        newInvoice.customer_id, newInvoice.invoice_date, `Payment for Invoice #${newInvoice.invoice_number}`, 
        newInvoice.id, newInvoice.payment_received, 'payment'
      ]);
    }

    await query('COMMIT');
    res.json(newInvoice);
  } catch (e) {
    await query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

// --- LEDGER API ---
app.get('/api/ledger', authenticate, async (req, res) => {
  try {
    const query = `
      SELECT l.*, c.name as customer_name
      FROM ledger l
      JOIN customers c ON l.customer_id = c.id
      ORDER BY l.date DESC, l.created_at DESC
    `;
    const result = await query(query);
    res.json(result.rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- FBR API INTEGRATION ---
app.post('/api/fbr/submit', authenticate, async (req, res) => {
  const { invoiceId } = req.body;
  try {
    const invRes = await query(`
      SELECT i.*, c.name as customer_name, c.company_name as customer_company, 
             c.ntn_cnic as customer_ntn, c.province as customer_province, 
             c.address as customer_address, c.customer_type
      FROM invoices i
      JOIN customers c ON i.customer_id = c.id
      WHERE i.id = $1
    `, [invoiceId]);
    
    if (invRes.rows.length === 0) return res.status(404).json({ error: 'Invoice not found' });
    const inv = invRes.rows[0];
    const itemsRes = await query('SELECT * FROM invoice_items WHERE invoice_id = $1', [invoiceId]);
    const items = itemsRes.rows;
    const settingsRes = await query('SELECT * FROM company_settings LIMIT 1');
    const s = settingsRes.rows[0];
    
    if (!s.fbr_bearer_token) return res.status(400).json({ error: 'FBR Bearer Token not configured' });

    const payload = {
      invoiceType: "Sale Invoice",
      invoiceDate: inv.invoice_date instanceof Date ? inv.invoice_date.toISOString().split('T')[0] : inv.invoice_date,
      sellerNTNCNIC: s.ntn,
      sellerBusinessName: s.name,
      sellerProvince: "Islamabad",
      sellerAddress: s.address,
      buyerNTNCNIC: inv.customer_ntn || "",
      buyerBusinessName: inv.customer_company || inv.customer_name,
      buyerProvince: inv.customer_province,
      buyerAddress: inv.customer_address,
      buyerRegistrationType: inv.customer_type,
      invoiceRefNo: "",
      items: items.map(item => ({
        hsCode: "9813.0000",
        productDescription: item.description,
        rate: "18%",
        uoM: "Numbers",
        quantity: parseFloat(item.quantity),
        totalValues: parseFloat(item.total_with_gst),
        valueSalesExcludingST: parseFloat(item.sale_value),
        fixedNotifiedValueOrRetailPrice: 0,
        salesTaxApplicable: parseFloat(item.gst_amount),
        salesTaxWithheldAtSource: 0,
        extraTax: 0,
        furtherTax: 0,
        sroScheduleNo: "",
        fedPayable: 0,
        discount: parseFloat(item.discount),
        saleType: "Services at standard rate",
        sroItemSerialNo: ""
      }))
    };

    const apiUrl = s.fbr_environment === 'Production' 
        ? 'https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata'
        : 'https://gw.fbr.gov.pk/di_data/v1/di/postinvoicedata_sb';

    const fbrRes = await axios.post(apiUrl, payload, {
      headers: { 'Authorization': `Bearer ${s.fbr_bearer_token}`, 'Content-Type': 'application/json' }
    });

    if (fbrRes.data.code === "100") {
        const irn = fbrRes.data.irn;
        const qrUrl = `https://iris.fbr.gov.pk/jsf/verify_invoice.jsf?irn=${irn}`;
        await query(`UPDATE invoices SET fbr_status = 'Submitted', fbr_irn = $1, fbr_qr_url = $2 WHERE id = $3`, [irn, qrUrl, invoiceId]);
        res.json({ success: true, irn, qrUrl });
    } else {
        res.status(400).json({ error: fbrRes.data.message || 'FBR rejected the invoice' });
    }
  } catch (e) {
    res.status(500).json({ error: e.response?.data?.message || e.message });
  }
});

// --- DASHBOARD API ---
app.get('/api/dashboard/stats', authenticate, async (req, res) => {
  try {
    const stats = {};
    const customersCount = await query('SELECT COUNT(*) AS count FROM customers');
    stats.totalCustomers = parseInt(customersCount.rows[0].count);
    
    // Monthly stats with cross-db compatibility
    const invoicesMonthQuery = dbType === 'postgres' 
      ? `SELECT COUNT(*) AS count, SUM(grand_total) as revenue, SUM(total_gst) as gst 
         FROM invoices 
         WHERE date_trunc('month', invoice_date) = date_trunc('month', CURRENT_DATE)`
      : `SELECT COUNT(*) AS count, SUM(grand_total) as revenue, SUM(total_gst) as gst 
         FROM invoices 
         WHERE strftime('%m', invoice_date) = strftime('%m', 'now') 
         AND strftime('%Y', invoice_date) = strftime('%Y', 'now')`;
         
    const invoicesMonth = await query(invoicesMonthQuery);
    stats.invoicesThisMonth = parseInt(invoicesMonth.rows[0].count);
    stats.revenueThisMonth = parseFloat(invoicesMonth.rows[0].revenue || 0);
    stats.gstCollectedThisMonth = parseFloat(invoicesMonth.rows[0].gst || 0);
    
    const pendingPayments = await query('SELECT SUM(balance_due) AS pending FROM invoices');
    stats.pendingPayments = parseFloat(pendingPayments.rows[0].pending || 0);
    
    const fbrTodayQuery = dbType === 'postgres'
      ? `SELECT COUNT(*) AS count FROM invoices WHERE fbr_status = 'Submitted' AND created_at >= CURRENT_DATE`
      : `SELECT COUNT(*) AS count FROM invoices WHERE fbr_status = 'Submitted' AND date(created_at) = date('now')`;
      
    const fbrToday = await query(fbrTodayQuery);
    stats.fbrSubmissionsToday = parseInt(fbrToday.rows[0].count);
    
    const recentInvoices = await query(`SELECT i.*, c.name as customer_name FROM invoices i JOIN customers c ON i.customer_id = c.id ORDER BY i.created_at DESC LIMIT 10`);
    stats.recentInvoices = recentInvoices.rows;
    
    const topCustomers = await query(`SELECT c.name, SUM(i.grand_total) as total_business FROM invoices i JOIN customers c ON i.customer_id = c.id GROUP BY c.name ORDER BY total_business DESC LIMIT 5`);
    stats.topCustomers = topCustomers.rows;
    
    res.json(stats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// --- HEALTH / FBR STATUS ---
app.get('/api/health', async (req, res) => {
  try {
    const settings = await query('SELECT fbr_bearer_token, fbr_environment FROM company_settings LIMIT 1');
    const hasToken = !!settings.rows[0]?.fbr_bearer_token;
    res.json({ 
        status: 'ok', 
        fbr_connected: hasToken,
        fbr_environment: settings.rows[0]?.fbr_environment || 'Not Configured'
    });
  } catch (e) {
    res.status(500).json({ status: 'error' });
  }
});

// Initialization and Startup
const start = async () => {
  try {
    await initDb();
    
    // Create first user if not exists (Admin/admin123)
    const usersCount = await query('SELECT COUNT(*) AS count FROM users');
    if (parseInt(usersCount.rows[0].count) === 0) {
      const hashed = await bcrypt.hash('admin123', 10);
      await query('INSERT INTO users (username, password) VALUES ($1, $2)', ['admin', hashed]);
      console.log('Default user created: admin / admin123');
    }

    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (e) {
    console.error('Failed to start server:', e);
  }
};

start();
