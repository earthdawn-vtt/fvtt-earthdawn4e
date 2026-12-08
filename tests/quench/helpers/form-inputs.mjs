/**
 * Test Instructions
 * Test-only helpers read and edit text, number, and single-select fields and check
 * their input names. Checkbox values use checked; the other fields use value.
 */

/**
 * Read the value exposed by a form control.
 * @param {HTMLInputElement|HTMLSelectElement} input The control to read.
 * @returns {boolean|string} Its checkbox state or the value for text, number, and single-select fields.
 */
export function readInputValue( input ) {
  return input.type === "checkbox" ? input.checked : input.value;
}

/**
 * Edit a form control using the property submitted for its control type.
 * @param {HTMLInputElement|HTMLSelectElement} input The control to edit.
 * @param {boolean|number|string} value The desired value.
 */
export function writeInputValue( input, value ) {
  if ( input.type === "checkbox" ) input.checked = Boolean( value );
  else input.value = String( value );
}

/**
 * Require exactly the expected input names with no duplicates.
 * @param {Function} expect The test runner's assertion helper.
 * @param {string[]} actualNames The rendered control names.
 * @param {string[]} names The expected schema paths.
 */
export function assertInputNames( expect, actualNames, names ) {
  expect( actualNames ).to.have.lengthOf( names.length );
  expect( new Set( actualNames ).size ).to.equal( actualNames.length );
  expect( actualNames ).to.have.members( names );
}
