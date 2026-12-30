// Creates the database and all tables by running schema.sql.
// Usage: npm run db:init
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

async function initDb() {
  // Connect WITHOUT a database first, because the database
  // itself may not exist yet - schema.sql creates it.
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
  });

  const sql = fs.readFileSync(path.join(__dirname, '../../schema.sql'), 'utf8');
  await connection.query(sql);
  await connection.end();
  console.log('Database and tables are ready.');
}

initDb().catch((err) => {
  console.error('Database setup failed:', err.message);
  process.exit(1);
});
