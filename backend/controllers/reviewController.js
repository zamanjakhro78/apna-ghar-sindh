const db = require('../config/db');

async function recomputeAgentRating(agentId) {
  const { rows } = await db.query(
    `SELECT ROUND(AVG(rating), 1) AS avg_rating FROM reviews WHERE agent_id = ? AND status = 'visible'`,
    [agentId]
  );
  await db.query('UPDATE agents SET rating = ? WHERE id = ?', [rows[0].avg_rating || 0, agentId]);
}

async function getAgentReviews(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT r.id, r.rating, r.comment, r.status, r.created_at, r.updated_at, r.user_id, u.full_name AS reviewer_name
       FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.agent_id = ? AND (r.status = 'visible' OR r.user_id = ?)
       ORDER BY r.created_at DESC`,
      [req.params.id, req.user ? req.user.id : 0]
    );
    const data = rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      created_at: r.created_at,
      updated_at: r.updated_at,
      reviewer_name: r.reviewer_name,
      mine: !!(req.user && r.user_id === req.user.id),
      hidden: r.status === 'hidden',
    }));
    const visible = rows.filter((r) => r.status === 'visible');
    const average = visible.length
      ? Math.round((visible.reduce((t, r) => t + r.rating, 0) / visible.length) * 10) / 10
      : 0;
    res.json({ success: true, data, summary: { average, count: visible.length } });
  } catch (err) {
    next(err);
  }
}

async function submitAgentReview(req, res, next) {
  try {
    const { id: agentId } = req.params;
    const { rating, comment } = req.body;

    const ratingNum = Number(rating);
    if (!Number.isInteger(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return res
        .status(422)
        .json({ success: false, message: 'Rating must be a whole number from 1 to 5.' });
    }
    const text = comment === undefined || comment === null ? null : String(comment).trim();
    if (text && text.length > 1500) {
      return res
        .status(422)
        .json({ success: false, message: 'Reviews can be up to 1,500 characters.' });
    }

    const agent = await db.query('SELECT id, user_id FROM agents WHERE id = ?', [agentId]);
    if (agent.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Agent not found' });
    }
    if (agent.rows[0].user_id === req.user.id) {
      return res
        .status(400)
        .json({ success: false, message: 'You cannot review your own agent profile.' });
    }

    const existing = await db.query(
      'SELECT id, status FROM reviews WHERE agent_id = ? AND user_id = ?',
      [agentId, req.user.id]
    );

    let created = false;
    if (existing.rows.length > 0) {
      await db.query(
        'UPDATE reviews SET rating = ?, comment = ?, updated_at = NOW() WHERE id = ? AND user_id = ?',
        [ratingNum, text || null, existing.rows[0].id, req.user.id]
      );
    } else {
      await db.query(
        'INSERT INTO reviews (agent_id, user_id, rating, comment) VALUES (?, ?, ?, ?)',
        [agentId, req.user.id, ratingNum, text || null]
      );
      created = true;
    }

    await recomputeAgentRating(agentId);
    res.status(created ? 201 : 200).json({
      success: true,
      message: created ? 'Thank you — your review was posted.' : 'Your review was updated.',
    });
  } catch (err) {
    next(err);
  }
}

async function deleteMyReview(req, res, next) {
  try {
    const r = await db.query('DELETE FROM reviews WHERE agent_id = ? AND user_id = ?', [
      req.params.id,
      req.user.id,
    ]);
    if (!r.rowCount)
      return res.status(404).json({ success: false, message: 'You have not reviewed this agent.' });
    await recomputeAgentRating(req.params.id);
    res.json({ success: true, message: 'Your review was deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = { getAgentReviews, submitAgentReview, deleteMyReview };
