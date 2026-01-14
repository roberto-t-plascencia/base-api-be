// controllers/portfolioController.js
import mongoose from 'mongoose';
import Portfolio from '../models/portfolio.js';

// helper: ensure value is an array
const asArray = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);

/**
 * POST /api/portfolios
 */
export const createPortfolio = async (req, res) => {
  try {
    const {
      allocator_id,
      investment_type,
      geographic_focus,
      target_industry,
      investment_min_size,
      investment_max_size,
      employee_min_range,
      employee_max_range,
      investment_thesis,
      preferences,
      deal_execution,
      investment_timeline,
      follow_on_capacity,
      value_add_capabilities,
      preferred_contact_method,
      intro_message_tone,
      info_sharing_level,
      response_handling,
      geographic_exclusion,
    } = req.body;

    if (!allocator_id) {
      return res.status(400).json({ error: 'allocator_id is required' });
    }

    const doc = await Portfolio.create({
      allocator_id,
      investment_type,
      geographic_focus: asArray(geographic_focus),
      target_industry: asArray(target_industry),
      investment_min_size,
      investment_max_size,
      employee_min_range,
      employee_max_range,
      investment_thesis,
      preferences,
      deal_execution,
      investment_timeline,
      follow_on_capacity: asArray(follow_on_capacity),
      value_add_capabilities,
      preferred_contact_method,
      intro_message_tone,
      info_sharing_level,
      response_handling,
      geographic_exclusion,
    });

    return res.status(201).json(doc);
  } catch (err) {
    console.error('createPortfolio error:', err);
    return res.status(500).json({ error: 'Failed to create portfolio' });
  }
};

/**
 * GET /api/portfolios
 */
export const listPortfolios = async (_req, res) => {
  try {
    const docs = await Portfolio.find({})
      .sort({ createdAt: -1 })
      .select('-__v')
      .lean();
    return res.json(docs);
  } catch (err) {
    console.error('listPortfolios error:', err);
    return res.status(500).json({ error: 'Failed to fetch portfolios' });
  }
};

/**
 * GET /api/portfolios/:id
 */
export const getPortfolio = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid id format' });
    }

    const doc = await Portfolio.findById(id).lean();
    if (!doc) return res.status(404).json({ error: 'Not found' });

    return res.json(doc);
  } catch (err) {
    console.error('getPortfolio error:', err);
    return res.status(500).json({ error: 'Failed to fetch portfolio' });
  }
};

/**
 * PUT /api/portfolios/:id
 */
export const updatePortfolio = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid id format' });
    }

    const body = { ...req.body };
    if ('geographic_focus' in body) body.geographic_focus = asArray(body.geographic_focus);
    if ('target_industry' in body) body.target_industry = asArray(body.target_industry);
    if ('follow_on_capacity' in body) body.follow_on_capacity = asArray(body.follow_on_capacity);

    const doc = await Portfolio.findByIdAndUpdate(id, body, {
      new: true,
      runValidators: true,
    });

    if (!doc) return res.status(404).json({ error: 'Not found' });
    return res.json(doc);
  } catch (err) {
    console.error('updatePortfolio error:', err);
    return res.status(500).json({ error: 'Failed to update portfolio' });
  }
};

/**
 * DELETE /api/portfolios/:id
 */
export const deletePortfolio = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: 'Invalid id format' });
    }

    const doc = await Portfolio.findByIdAndDelete(id);
    if (!doc) return res.status(404).json({ error: 'Not found' });

    return res.status(200).json({
      message: 'Portfolio deleted successfully',
      deletedId: id,
    });
  } catch (err) {
    console.error('deletePortfolio error:', err);
    return res.status(500).json({ error: 'Failed to delete portfolio' });
  }
};