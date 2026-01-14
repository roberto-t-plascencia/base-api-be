import jwt from 'jsonwebtoken';
import User from '../models/User.js';



export const protect = async (req, res, next) => {
  const JWT_SECRET = (process.env.JWT_SECRET || process.env.SECRET_ACCESS_TOKEN || "").trim();
  try {
    const token = req.cookies.token || req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      return res.status(401).json({ message: 'No token, authorization denied' });
    }

    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id).select('-password');
    
    if (!user) {
      return res.status(401).json({ message: 'Token is not valid' });
    }

    req.user = user;
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(401).json({ message: 'Token is not valid' });
  }
};

// You can keep default export if needed elsewhere
export default protect;