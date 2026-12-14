import mongoose from 'mongoose';
import { PAGINATION } from '../constants/index.js';

class ApiFeatures {
  constructor(query, queryString) {
    this.query = query;
    this.queryString = queryString;
    this.totalCount = 0;
    this.isCursorMode = false;
  }

  search(searchFields = []) {
    if (this.queryString.search && searchFields.length > 0) {
      const sanitized = String(this.queryString.search).replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');
      const searchRegex = new RegExp(sanitized, 'i');
      const searchConditions = searchFields.map((field) => ({
        [field]: searchRegex,
      }));
      this.query = this.query.find({ $or: searchConditions });
    }
    return this;
  }

  filter() {
    const queryObj = { ...this.queryString };
    const excludedFields = ['page', 'limit', 'sort', 'fields', 'search', 'cursor'];
    excludedFields.forEach((field) => delete queryObj[field]);

    // Advanced filtering: gte, gt, lte, lt
    let queryStr = JSON.stringify(queryObj);
    queryStr = queryStr.replace(
      /\b(gte|gt|lte|lt)\b/g,
      (match) => `$${match}`
    );

    this.query = this.query.find(JSON.parse(queryStr));
    return this;
  }

  sort() {
    if (this.queryString.sort && this.queryString.sort !== 'featured') {
      const sortBy = this.queryString.sort.split(',').join(' ');
      this.query = this.query.sort(sortBy);
    } else {
      this.query = this.query.sort('-createdAt');
    }
    return this;
  }

  selectFields() {
    if (this.queryString.fields) {
      const fields = this.queryString.fields.split(',').join(' ');
      this.query = this.query.select(fields);
    } else {
      this.query = this.query.select('-__v');
    }
    return this;
  }

  paginate() {
    const limit = Math.min(
      PAGINATION.MAX_LIMIT,
      Math.max(1, parseInt(this.queryString.limit, 10) || PAGINATION.DEFAULT_LIMIT)
    );
    this.limit = limit;

    // Cursor-based O(1) pagination when ?cursor=<objectId> is supplied
    if (this.queryString.cursor && mongoose.isValidObjectId(this.queryString.cursor)) {
      this.isCursorMode = true;
      this.query = this.query
        .find({ _id: { $lt: new mongoose.Types.ObjectId(this.queryString.cursor) } })
        .sort({ _id: -1 })
        .limit(limit + 1);
      return this;
    }

    const page = Math.max(1, parseInt(this.queryString.page, 10) || PAGINATION.DEFAULT_PAGE);
    const skip = (page - 1) * limit;

    this.query = this.query.skip(skip).limit(limit);
    this.page = page;

    return this;
  }

  /**
   * Format results when cursor pagination is active (slices extra lookahead doc).
   */
  extractCursorResults(docs) {
    if (!this.isCursorMode) {
      return { items: docs, pagination: this.getPagination() };
    }
    const hasNextPage = docs.length > this.limit;
    const items = hasNextPage ? docs.slice(0, this.limit) : docs;
    const nextCursor = hasNextPage && items.length > 0 ? items[items.length - 1]._id : null;

    return {
      items,
      pagination: {
        mode: 'cursor',
        limit: this.limit,
        hasNextPage,
        nextCursor,
      },
    };
  }

  async countDocuments(Model, filter = {}) {
    this.totalCount = await Model.countDocuments(filter);
    return this;
  }

  getPagination() {
    const totalPages = Math.ceil(this.totalCount / this.limit);
    return {
      page: this.page,
      limit: this.limit,
      totalPages,
      total: this.totalCount,        // alias kept for backward compatibility
      totalResults: this.totalCount,
      hasNextPage: this.page < totalPages,
      hasPrevPage: this.page > 1,
    };
  }
}

export default ApiFeatures;
