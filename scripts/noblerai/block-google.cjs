const orig = global.fetch;
const blocked = (input) =>
  /(^|\.)(googleapis\.com|google\.com|gstatic\.com|googleusercontent\.com)$/i.test(
    new URL(input.url || input).hostname,
  );
global.fetch = async (input, ...args) => {
  if (blocked(input)) {
    console.log('Google offline:', new URL(input.url || input).hostname);
    throw TypeError('offline');
  }
  return orig(input, ...args);
};
