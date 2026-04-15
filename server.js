const express = require('express');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'altin-gunu-secret-key-2024';
const DB_PATH = path.join(__dirname, 'altingunu.db');

let db;

// ===== DB HELPERS =====
function saveDb() {
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function run(sql, params = []) {
  db.run(sql, params);
  saveDb();
}

function get(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  let row = null;
  if (stmt.step()) row = stmt.getAsObject();
  stmt.free();
  return row;
}

function all(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) rows.push(stmt.getAsObject());
  stmt.free();
  return rows;
}

function getLastId() {
  return get('SELECT last_insert_rowid() as id').id;
}

// ===== INIT =====
async function startServer() {
  const SQL = await initSqlJs();

  // Load or create DB
  if (fs.existsSync(DB_PATH)) {
    const buf = fs.readFileSync(DB_PATH);
    db = new SQL.Database(buf);
  } else {
    db = new SQL.Database();
  }

  // Create tables
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS groups_table (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    max_members INTEGER NOT NULL DEFAULT 8,
    amount REAL NOT NULL DEFAULT 1,
    day TEXT NOT NULL,
    description TEXT,
    creator_id INTEGER NOT NULL,
    current_turn INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS memberships (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    group_id INTEGER NOT NULL,
    role TEXT NOT NULL DEFAULT 'Uye',
    status TEXT NOT NULL DEFAULT 'waiting',
    turn_order INTEGER NOT NULL,
    joined_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  saveDb();

  // Seed if empty
  const userCount = get('SELECT COUNT(*) as c FROM users');
  if (userCount.c === 0) seedData();

  // Middleware
  app.use(cors());
  app.use(express.json());
  app.use(express.static(path.join(__dirname, 'public')));

  // ===== AUTH MIDDLEWARE =====
  function authMiddleware(req, res, next) {
    const token = req.headers.authorization?.split(' ')[1];
    if (!token) return res.status(401).json({ error: 'Giris yapmaniz gerekiyor' });
    try {
      req.user = jwt.verify(token, JWT_SECRET);
      next();
    } catch {
      res.status(401).json({ error: 'Gecersiz oturum' });
    }
  }

  // ===== AUTH ROUTES =====
  app.post('/api/register', (req, res) => {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Tum alanlar zorunludur' });

    const existing = get('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) return res.status(409).json({ error: 'Bu e-posta zaten kayitli' });

    const hash = bcrypt.hashSync(password, 10);
    run('INSERT INTO users (name, email, password) VALUES (?, ?, ?)', [name, email, hash]);
    const id = getLastId();
    const token = jwt.sign({ id, name, email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id, name, email } });
  });

  app.post('/api/login', (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'E-posta ve sifre gerekli' });

    const user = get('SELECT * FROM users WHERE email = ?', [email]);
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'E-posta veya sifre hatali' });
    }

    const token = jwt.sign({ id: user.id, name: user.name, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, name: user.name, email: user.email } });
  });

  app.get('/api/me', authMiddleware, (req, res) => {
    const user = get('SELECT id, name, email FROM users WHERE id = ?', [req.user.id]);
    if (!user) return res.status(404).json({ error: 'Kullanici bulunamadi' });
    res.json(user);
  });

  // ===== GROUP ROUTES =====
  app.get('/api/groups', (req, res) => {
    const { search, category } = req.query;
    let query = `SELECT g.*, u.name as creator_name FROM groups_table g JOIN users u ON g.creator_id = u.id WHERE 1=1`;
    const params = [];

    if (search) {
      query += ` AND (g.name LIKE ? OR g.description LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`);
    }
    if (category) {
      query += ` AND g.category = ?`;
      params.push(category);
    }
    query += ' ORDER BY g.created_at DESC';

    const groups = all(query, params);
    groups.forEach(g => {
      g.members = all('SELECT m.*, u.name, u.email FROM memberships m JOIN users u ON m.user_id = u.id WHERE m.group_id = ? ORDER BY m.turn_order ASC', [g.id]);
      g.member_count = g.members.length;
    });
    res.json(groups);
  });

  app.get('/api/groups/:id', (req, res) => {
    const group = get('SELECT g.*, u.name as creator_name FROM groups_table g JOIN users u ON g.creator_id = u.id WHERE g.id = ?', [parseInt(req.params.id)]);
    if (!group) return res.status(404).json({ error: 'Grup bulunamadi' });

    group.members = all('SELECT m.*, u.name, u.email FROM memberships m JOIN users u ON m.user_id = u.id WHERE m.group_id = ? ORDER BY m.turn_order ASC', [group.id]);
    group.member_count = group.members.length;
    res.json(group);
  });

  app.post('/api/groups', authMiddleware, (req, res) => {
    const { name, category, max_members, amount, day, description } = req.body;
    if (!name || !category || !day) return res.status(400).json({ error: 'Zorunlu alanlar eksik' });

    run('INSERT INTO groups_table (name, category, max_members, amount, day, description, creator_id) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [name, category, max_members || 8, amount || 1, day, description || '', req.user.id]);
    const groupId = getLastId();

    run('INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, groupId, 'Kurucu', 'current', 1]);

    const group = get('SELECT * FROM groups_table WHERE id = ?', [groupId]);
    group.members = all('SELECT m.*, u.name, u.email FROM memberships m JOIN users u ON m.user_id = u.id WHERE m.group_id = ? ORDER BY m.turn_order ASC', [groupId]);
    group.member_count = group.members.length;
    res.json(group);
  });

  app.post('/api/groups/:id/join', authMiddleware, (req, res) => {
    const groupId = parseInt(req.params.id);
    const group = get('SELECT * FROM groups_table WHERE id = ?', [groupId]);
    if (!group) return res.status(404).json({ error: 'Grup bulunamadi' });

    const memberCount = get('SELECT COUNT(*) as c FROM memberships WHERE group_id = ?', [groupId]).c;
    if (memberCount >= group.max_members) return res.status(400).json({ error: 'Grup dolu' });

    const existing = get('SELECT id FROM memberships WHERE user_id = ? AND group_id = ?', [req.user.id, groupId]);
    if (existing) return res.status(400).json({ error: 'Zaten bu grubun uyesisiniz' });

    run('INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, groupId, 'Uye', 'waiting', memberCount + 1]);
    res.json({ message: 'Gruba katildiniz!' });
  });

  app.post('/api/groups/:id/leave', authMiddleware, (req, res) => {
    const groupId = parseInt(req.params.id);
    const membership = get('SELECT * FROM memberships WHERE user_id = ? AND group_id = ?', [req.user.id, groupId]);
    if (!membership) return res.status(400).json({ error: 'Bu grubun uyesi degilsiniz' });
    if (membership.role === 'Kurucu') return res.status(400).json({ error: 'Kurucu gruptan ayrilamaz' });

    run('DELETE FROM memberships WHERE user_id = ? AND group_id = ?', [req.user.id, groupId]);
    res.json({ message: 'Gruptan ayrildiniz' });
  });

  // ===== STATS =====
  app.get('/api/stats', (req, res) => {
    const groups = get('SELECT COUNT(*) as c FROM groups_table').c;
    const users = get('SELECT COUNT(*) as c FROM users').c;
    const done = get("SELECT COUNT(*) as c FROM memberships WHERE status = 'done'").c;
    res.json({ groups, users, completedTurns: done });
  });

  // SPA fallback
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  app.listen(PORT, () => {
    console.log(`Altin Gunu sunucusu http://localhost:${PORT} adresinde calisiyor`);
  });
}

// ===== SEED DATA =====
function seedData() {
  const hash = bcrypt.hashSync('123456', 10);

  const users = [
    ['Ayse Yilmaz', 'ayse@mail.com'], ['Fatma Demir', 'fatma@mail.com'],
    ['Zeynep Kaya', 'zeynep@mail.com'], ['Elif Sahin', 'elif@mail.com'],
    ['Merve Celik', 'merve@mail.com'], ['Seda Arslan', 'seda@mail.com'],
    ['Hatice Ozturk', 'hatice@mail.com'], ['Sultan Yildiz', 'sultan@mail.com'],
    ['Emine Koc', 'emine@mail.com'], ['Hacer Aydin', 'hacer@mail.com'],
    ['Deniz Aktas', 'deniz@mail.com'], ['Canan Gunes', 'canan@mail.com'],
    ['Nuriye Bayrak', 'nuriye@mail.com'], ['Sevgi Tunc', 'sevgi@mail.com'],
    ['Guler Acar', 'guler@mail.com'], ['Pinar Dogan', 'pinar@mail.com'],
  ];
  users.forEach(u => run('INSERT INTO users (name, email, password) VALUES (?, ?, ?)', [u[0], u[1], hash]));

  // Group 1
  run("INSERT INTO groups_table (name, category, max_members, amount, day, description, creator_id, current_turn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ['Cuma Altin Gunu', 'arkadas', 8, 1, 'cuma', 'Her cuma bir araya gelip altin biriktiriyoruz. Keyifli sohbetler ve altin!', 1, 2]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [1, 1, 'Kurucu', 'done', 1]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [2, 1, 'Uye', 'current', 2]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [3, 1, 'Uye', 'waiting', 3]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [4, 1, 'Uye', 'waiting', 4]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [5, 1, 'Uye', 'waiting', 5]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [6, 1, 'Uye', 'waiting', 6]);

  // Group 2
  run("INSERT INTO groups_table (name, category, max_members, amount, day, description, creator_id, current_turn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ['Aile Altin Gunu', 'aile', 10, 2, 'cumartesi', 'Ailemizin altin gunu grubu. Her ay duzenli olarak bir araya geliyoruz.', 7, 3]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [7, 2, 'Kurucu', 'done', 1]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [8, 2, 'Uye', 'done', 2]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [9, 2, 'Uye', 'current', 3]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [10, 2, 'Uye', 'waiting', 4]);

  // Group 3
  run("INSERT INTO groups_table (name, category, max_members, amount, day, description, creator_id, current_turn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ['Ofis Biriktirme Kulubu', 'is', 6, 0.5, 'persembe', 'Is arkadaslarimizla kurdugumuz altin biriktirme grubu.', 11, 1]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [11, 3, 'Kurucu', 'current', 1]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [12, 3, 'Uye', 'waiting', 2]);

  // Group 4
  run("INSERT INTO groups_table (name, category, max_members, amount, day, description, creator_id, current_turn) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ['Mahalle Komsulari', 'mahalle', 12, 1.5, 'carsamba', 'Mahallemizdeki komsularla altin gunu. Herkes davetli!', 13, 4]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [13, 4, 'Kurucu', 'done', 1]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [14, 4, 'Uye', 'done', 2]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [15, 4, 'Uye', 'done', 3]);
  run("INSERT INTO memberships (user_id, group_id, role, status, turn_order) VALUES (?, ?, ?, ?, ?)", [16, 4, 'Uye', 'current', 4]);

  console.log('Sample data seeded.');
}

startServer().catch(err => {
  console.error('Server start failed:', err);
  process.exit(1);
});
