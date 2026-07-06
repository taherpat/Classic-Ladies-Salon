// asyncHandler.js — eliminates the repeated `try { ... } catch (err) { next(err); }`
// boilerplate that was copy-pasted into every single controller function.
//
// Express doesn't automatically catch rejected promises from async route handlers —
// if an `async (req, res, next) => {...}` function throws or rejects, Express has no
// idea, and the request just hangs. The old pattern wrapped every function body in
// its own try/catch to forward errors to `next(err)` manually. This does the exact
// same thing, once, so individual controller functions don't have to.
//
// Before:
//   const getThing = async (req, res, next) => {
//     try {
//       ...
//     } catch (err) { next(err); }
//   };
//
// After:
//   const getThing = asyncHandler(async (req, res, next) => {
//     ...
//   });
//
// Behavior is identical — any thrown error or rejected promise still ends up at
// Express's global error handler in app.js, exactly as before.
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = { asyncHandler };
