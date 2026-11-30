const express = require('express');
const User = require('../models/User');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { doDepartmentsMatch } = require('../utils/deptHelper');

const router = express.Router();
router.use(requireAuth, requireAdmin);

// GET /api/admin/pending - List all pending HOD registration requests (Faculty requests are handled by HODs)
router.get('/pending', async (req, res) => {
  const users = await User.find({ role: 'hod', status: 'pending' }).select('-password').sort({ createdAt: -1 });
  res.json(users);
});

// GET /api/admin/approved - List approved HOD accounts (or all staff if ?all=true)
router.get('/approved', async (req, res) => {
  const roleFilter = req.query.all === 'true' ? { $in: ['faculty', 'hod'] } : 'hod';
  const users = await User.find({ role: roleFilter, status: 'approved' })
    .select('-password')
    .sort({ approvedAt: -1, updatedAt: -1 });
  res.json(users);
});

// PATCH /api/admin/users/:id/role - Update user role between faculty and hod (MUST precede /:id/:action)
router.patch('/users/:id/role', async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;
  if (!['faculty', 'hod'].includes(role)) {
    return res.status(400).json({ message: 'Role must be either faculty or hod.' });
  }

  const user = await User.findById(id);
  if (!user) return res.status(404).json({ message: 'User not found.' });

  // If promoting to HOD, ensure department doesn't already have an approved HOD
  if (role === 'hod') {
    const approvedHods = await User.find({
      _id: { $ne: user._id },
      role: 'hod',
      status: 'approved',
    });
    const existingHod = approvedHods.find((h) => doDepartmentsMatch(h.department, user.department));
    if (existingHod) {
      return res.status(400).json({
        message: `Cannot promote to HOD: Department "${user.department}" already has an active HOD (${existingHod.name} - ${existingHod.email}).`,
      });
    }
  }

  user.role = role;
  await user.save();

  const userObj = user.toObject();
  delete userObj.password;
  res.json({ user: userObj, message: `Role updated to ${role}.` });
});

// PATCH /api/admin/users/:id/approve  or  /reject
router.patch('/users/:id/:action', async (req, res) => {
  const { id, action } = req.params;
  if (!['approve', 'reject'].includes(action)) {
    return res.status(400).json({ message: 'Invalid action.' });
  }

  const user = await User.findById(id);
  if (!user) return res.status(404).json({ message: 'User not found.' });

  if (action === 'reject') {
    user.status = 'rejected';
    await user.save();
    return res.json({
      user: user.toObject({ transform: (doc, ret) => { delete ret.password; return ret; } }),
      message: 'User request rejected.',
    });
  }

  // Action is approve:
  // Enforce: Each department must have only ONE HOD account
  if (user.role === 'hod') {
    const approvedHods = await User.find({
      _id: { $ne: user._id },
      role: 'hod',
      status: 'approved',
    });
    const existingHod = approvedHods.find((h) => doDepartmentsMatch(h.department, user.department));
    if (existingHod) {
      return res.status(400).json({
        message: `Approval failed: Department "${user.department}" already has an active HOD (${existingHod.name} - ${existingHod.email}). Each department must have only ONE HOD account.`,
      });
    }
  }

  // Mark account as approved
  user.status = 'approved';
  user.approvedAt = new Date();
  await user.save();

  const userObj = user.toObject();
  delete userObj.password;

  res.json({
    user: userObj,
    message: 'Account approved successfully.',
  });
});

module.exports = router;