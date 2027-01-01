'use strict';

/**
 * Error raised when the user's settings are invalid (bad dates, too many pages, ...).
 * The message is written for end users, so the server may send it back to the browser.
 * Any other error type is treated as an internal bug and is never shown to the client.
 */
class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InputError';
  }
}

module.exports = { InputError };
