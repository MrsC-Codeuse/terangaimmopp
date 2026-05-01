exports.requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin')
    return res.status(403).json({ success: false, message: 'Accès réservé aux administrateurs' });
  next();
};

exports.requireClient = (req, res, next) => {
  if (!req.user)
    return res.status(401).json({ success: false, message: 'Connexion requise' });
  next();
};
