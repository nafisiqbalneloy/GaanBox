'use strict';

/** An error whose message is meant for the person using the site. */
module.exports.Refuse = class Refuse extends Error {
  constructor(status, message) { super(message); this.status = status; }
};
