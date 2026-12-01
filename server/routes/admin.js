const express = require('express');
const mongoose = require('mongoose');
const User = require('../models/User');
const DepartmentBook = require('../models/DepartmentBook');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { doDepartmentsMatch } = require('../utils/deptHelper');

const router = express.Router();
router.use(requireAuth, requireAdmin);

async function swapHodRoles(currentHod, newUser) {
  let session = null;
  try {
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      if (currentHod) {
        const demoteRes = await User.updateOne(
          { _id: currentHod._id, role: 'hod', status: 'approved' },
          { $set: { role: 'faculty' } },
          { session }
        );
        if (demoteRes.matchedCount !== 1) {
          const err = new Error('Current HOD record changed concurrently. Please refresh and try again.');
          err.statusCode = 409;
          throw err;
        }
      }
      const promoteRes = await User.updateOne(
        { _id: newUser._id, role: 'faculty', status: 'approved' },
        { $set: { role: 'hod' } },
        { session }
      );
      if (promoteRes.matchedCount !== 1) {
        const err = new Error('Selected faculty account is no longer eligible for HOD promotion.');
        err.statusCode = 400;
        throw err;
      }
    });
    return;
  } catch (txErr) {
    const msg = txErr?.message || '';
    const isTxUnsupported =
      txErr?.code === 20 ||
      txErr?.codeName === 'IllegalOperation' ||
      /Transaction numbers are only allowed on a replica set|Transactions are not supported|replica set member or mongos/i.test(msg);
    if (!isTxUnsupported) {
      throw txErr;
    }
  } finally {
    if (session) {
      await session.endSession().catch(() => { });
    }
  }

  // Fallback path without transaction support: demote first, then promote; roll back demotion if promote fails.
  let demoted = false;
  try {
    if (currentHod) {
      const demoteRes = await User.updateOne(
        { _id: currentHod._id, role: 'hod', status: 'approved' },
        { $set: { role: 'faculty' } }
      );
      if (demoteRes.matchedCount !== 1) {
        const err = new Error('Current HOD record changed concurrently. Please refresh and try again.');
        err.statusCode = 409;
        throw err;
      }
      demoted = true;
    }
    const promoteRes = await User.updateOne(
      { _id: newUser._id, role: 'faculty', status: 'approved' },
      { $set: { role: 'hod' } }
    );
    if (promoteRes.matchedCount !== 1) {
      const err = new Error('Selected faculty account is no longer eligible for HOD promotion.');
      err.statusCode = 400;
      throw err;
    }
  } catch (err) {
    if (demoted && currentHod) {
      await User.updateOne({ _id: currentHod._id }, { $set: { role: 'hod' } }).catch((rollbackErr) => {
        console.error('Failed to roll back HOD demotion:', rollbackErr);
      });
    }
    throw err;
  }
}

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

// GET /api/admin/departments/:department/hod-candidates - Eligible approved faculty & handover warning counts
router.get('/departments/:department/hod-candidates', async (req, res) => {
  try {
    const department = String(req.params.department || '').trim();
    if (!department) {
      return res.status(400).json({ message: 'Department is required.' });
    }

    const [approvedFaculty, approvedHods, pendingFaculty] = await Promise.all([
      User.find({ role: 'faculty', status: 'approved' })
        .select('_id name email department')
        .sort({ name: 1, email: 1 }),
      User.find({ role: 'hod', status: 'approved' }).select('_id name email department'),
      User.find({ role: 'faculty', status: 'pending' }).select('_id department'),
    ]);

    const candidates = approvedFaculty
      .filter((u) => doDepartmentsMatch(u.department, department))
      .map((u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        department: u.department,
      }));

    const currentHod = approvedHods.find((h) => doDepartmentsMatch(h.department, department)) || null;

    const draftOrPendingBooksCount = currentHod
      ? await DepartmentBook.countDocuments({
        hodId: currentHod._id,
        status: { $in: ['draft', 'submitted_to_admin'] },
      })
      : 0;

    const pendingFacultyRequestsCount = pendingFaculty.filter((f) =>
      doDepartmentsMatch(f.department, department)
    ).length;

    res.json({
      department,
      currentHod: currentHod
        ? { id: currentHod._id, name: currentHod.name, email: currentHod.email, department: currentHod.department }
        : null,
      candidates,
      draftOrPendingBooksCount,
      pendingFacultyRequestsCount,
    });
  } catch (err) {
    console.error('Error fetching HOD candidates:', err);
    res.status(500).json({ message: 'Failed to load HOD candidates.' });
  }
});

// POST /api/admin/departments/change-hod - Replace a department's HOD atomically with an approved faculty
router.post('/departments/change-hod', async (req, res) => {
  try {
    const dept = String(req.body?.department || '').trim();
    const { newHodId } = req.body || {};

    if (!dept) {
      return res.status(400).json({ message: 'Department is required.' });
    }
    if (!newHodId) {
      return res.status(400).json({ message: 'newHodId is required.' });
    }
    if (!mongoose.Types.ObjectId.isValid(newHodId)) {
      return res.status(400).json({ message: 'Invalid newHodId format.' });
    }

    const newUser = await User.findById(newHodId);
    if (!newUser) {
      return res.status(404).json({ message: 'Selected user not found.' });
    }
    if (newUser.role !== 'faculty') {
      return res.status(400).json({ message: 'Only a faculty user can be promoted to HOD.' });
    }
    if (newUser.status !== 'approved') {
      return res.status(400).json({ message: 'Selected faculty account must be approved first.' });
    }
    if (!doDepartmentsMatch(newUser.department, dept)) {
      return res.status(400).json({
        message: `Selected faculty member belongs to "${newUser.department || 'none'}", not "${dept}".`,
      });
    }

    const approvedHods = await User.find({ role: 'hod', status: 'approved' });
    const currentHod = approvedHods.find((h) => doDepartmentsMatch(h.department, dept)) || null;

    await swapHodRoles(currentHod, newUser);

    const [updatedNewHod, updatedPrevHod] = await Promise.all([
      User.findById(newUser._id).select('-password'),
      currentHod ? User.findById(currentHod._id).select('-password') : Promise.resolve(null),
    ]);

    res.json({
      message: updatedPrevHod
        ? `HOD for ${dept} changed from ${updatedPrevHod.name} to ${updatedNewHod.name}.`
        : `HOD for ${dept} assigned to ${updatedNewHod.name}.`,
      newHod: updatedNewHod,
      previousHod: updatedPrevHod,
    });
  } catch (err) {
    console.error('Error changing department HOD:', err);
    res.status(err.statusCode || 500).json({
      message: err.message || 'Failed to change department HOD.',
    });
  }
});

// PATCH /api/admin/users/:id/role - Update user role (promote only when department has no HOD)
router.patch('/users/:id/role', async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;
  if (!['faculty', 'hod'].includes(role)) {
    return res.status(400).json({ message: 'Role must be either faculty or hod.' });
  }
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ message: 'Invalid user ID.' });
  }

  const user = await User.findById(id);
  if (!user) return res.status(404).json({ message: 'User not found.' });

  if (user.role === 'admin') {
    return res.status(400).json({ message: 'Cannot change role of an admin account.' });
  }

  if (user.role === 'hod' && role === 'faculty') {
    return res.status(400).json({
      message: 'Use Change HOD to replace the department HOD',
    });
  }

  if (role === 'hod') {
    if (user.status !== 'approved') {
      return res.status(400).json({ message: 'User account must be approved before promotion to HOD.' });
    }
    if (user.department) {
      const approvedHods = await User.find({
        _id: { $ne: user._id },
        role: 'hod',
        status: 'approved',
      });
      const existingHod = approvedHods.find((h) => doDepartmentsMatch(h.department, user.department));
      if (existingHod) {
        return res.status(400).json({
          message: 'Department already has a HOD. Use Change HOD.',
        });
      }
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