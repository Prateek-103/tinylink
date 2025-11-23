// server.js
const express = require('express');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('path');
const crypto = require('crypto');
const db = require('./db');
require('dotenv').config();

const app = express();
app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

app.use(express.json());
app.use(morgan('dev'));
//app.use(express.static("public"));

app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// Validate URL
function isValidUrl(u) {
  try {
    const parsed = new URL(u);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

// Code format rule
const CODE_REGEX = /^[A-Za-z0-9]{6,8}$/;

// Auto-generate code
function generateCode(len = 7) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.randomBytes(len);
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

// --------------------- HEALTH CHECK ----------------------
app.get('/healthz', (req, res) => {
  res.json({ ok: true, version: '1.0' });
});

// --------------------- CREATE LINK -----------------------
app.post('/api/links', async (req, res) => {
  try {
    const { url, code: customCode } = req.body;

    if (!url || !isValidUrl(url)) {
      return res.status(400).json({ error: 'Invalid URL' });
    }

    let finalCode;

    // If user gives custom code
    if (customCode) {
      if (!CODE_REGEX.test(customCode)) {
        return res.status(400).json({ error: 'Code must be 6-8 alphanumeric' });
      }
      finalCode = customCode;
    } else {
      // Auto-generate
      let c;
      for (let i = 0; i < 5; i++) {
        c = generateCode(7);
        const existing = await db.query('SELECT code FROM links WHERE code=$1', [c]);
        if (existing.rows.length === 0) {
          finalCode = c;
          break;
        }
      }
      if (!finalCode) finalCode = generateCode(8);
    }

    // Insert
    try {
      await db.query(
        'INSERT INTO links (code, url) VALUES ($1, $2)',
        [finalCode, url]
      );
    } catch (err) {
      if (err.code === '23505') return res.status(409).json({ error: 'Code already exists' });
      console.error(err);
      return res.status(500).json({ error: 'DB error' });
    }

    return res.status(201).json({
      code: finalCode,
      short: `${BASE_URL}/${finalCode}`,
      url,
      clicks: 0
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// --------------------- LIST LINKS ------------------------
app.get('/api/links', async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT code, url, clicks, last_clicked, created_at FROM links ORDER BY created_at DESC'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// --------------------- STATS FOR ONE ---------------------
app.get('/api/links/:code', async (req, res) => {
  const code = req.params.code;
  if (!CODE_REGEX.test(code)) return res.status(400).json({ error: 'Invalid code' });

  const { rows } = await db.query(
    'SELECT code, url, clicks, last_clicked, created_at FROM links WHERE code=$1',
    [code]
  );

  if (rows.length === 0) return res.status(404).json({ error: 'Not found' });

  res.json(rows[0]);
});

// --------------------- DELETE LINK -----------------------
app.delete('/api/links/:code', async (req, res) => {
  const code = req.params.code;

  if (!CODE_REGEX.test(code)) return res.status(400).json({ error: 'Invalid code' });

  const result = await db.query('DELETE FROM links WHERE code=$1', [code]);

  if (result.rowCount === 0) return res.status(404).json({ error: 'Not found' });

  res.status(204).send();
});

// --------------------- REDIRECT --------------------------

app.get('/code/:code', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'code.html'));
});

app.get('/:code', async (req, res, next) => {
  const code = req.params.code;

  if (!CODE_REGEX.test(code)) return next();

  const { rows } = await db.query('SELECT url FROM links WHERE code=$1', [code]);

  if (rows.length === 0) return res.status(404).send('Not found');

  await db.query(
    'UPDATE links SET clicks = clicks + 1, last_clicked = NOW() WHERE code=$1',
    [code]
  );

  res.redirect(302, rows[0].url);
});

// --------------------- START SERVER ----------------------
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
