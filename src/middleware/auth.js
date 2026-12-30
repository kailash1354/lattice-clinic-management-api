// Authentication middleware.
// The client sends the token like this:  Authorization: Bearer <token>
// If the token is valid, we attach the user to req.user and continue.
const jwt = require('jsonwebtoken');

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'No token provided. Please login first.' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // { id, role, name, email }
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token. Please login again.' });
  }
}

// Use after auth() to allow only one role, e.g. onlyRole('DOCTOR').
function onlyRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) {
      return res.status(403).json({ message: `Only a ${role.toLowerCase()} can do this.` });
    }
    next();
  };
}

module.exports = { auth, onlyRole };
