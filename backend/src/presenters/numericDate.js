function asFiniteNumber(decimalText) {
  if (
    (typeof decimalText !== 'string' && typeof decimalText !== 'number') ||
    decimalText === ''
  )
    throw new Error('Invalid stored numeric value');
  const value = Number(decimalText);
  if (!Number.isFinite(value))
    throw new Error('Non-finite stored numeric value');
  return value;
}
function asIsoDate(dateText) {
  if (
    typeof dateText !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateText) ||
    dateText.startsWith('0000-') ||
    !Number.isFinite(Date.parse(dateText)) ||
    new Date(dateText).toISOString().slice(0, 10) !== dateText
  )
    throw new Error('Invalid calendar date');
  return dateText;
}
module.exports = { asFiniteNumber, asIsoDate };
