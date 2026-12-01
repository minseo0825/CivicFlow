const mysql = require('mysql2');

const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  port: parseInt(process.env.DB_PORT) || 3306,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: ['DATE'],
  // DB(UTC) 시각을 서버 PC 시간대와 상관없이 UTC 로 해석한다
  timezone: 'Z',
});

module.exports = db.promise();