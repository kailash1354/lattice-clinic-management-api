// MySQL connection pool. A pool reuses a few open connections
// instead of opening a brand new one for every single request.
const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'clinic_management',
  waitForConnections: true,
  connectionLimit: 10,
});

module.exports = pool;
