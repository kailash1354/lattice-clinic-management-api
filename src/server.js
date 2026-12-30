// Entry point: load .env, then start listening.
require('dotenv').config();
const app = require('./app');

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Clinic Management API running on http://localhost:${PORT}`);
});
