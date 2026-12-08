/**
 * Test Instructions
 * Verify the Quench form helpers handle both checkbox states and text, number, and single-select fields.
 * Reject repeated, missing, or unexpected input names without loading Foundry.
 */
import { describe, expect, it } from "vitest";
import { readInputValue, writeInputValue, assertInputNames } from "../../quench/helpers/form-inputs.mjs";

describe( "Quench form control helpers", () => {
  it.each( [ true, false ] )( "reads and edits checkbox state %s rather than its value attribute", checked => {
    const input = { type: "checkbox", value: "on", checked: !checked };
    writeInputValue( input, checked );
    expect( input.checked ).toBe( checked );
    expect( readInputValue( input ) ).toBe( checked );
    expect( input.value ).toBe( "on" );
  } );

  it.each( [
    [ "text", "talent-melee-weapons" ],
    [ "number", 7 ],
    [ "select-one", "dwarf" ],
  ] )( "reads and edits text, number, and single-select fields through value (%s)", ( type, value ) => {
    const input = { type, value: "" };
    writeInputValue( input, value );
    expect( readInputValue( input ) ).toBe( String( value ) );
  } );

  it( "accepts all expected input names in any order", () => {
    expect( () => assertInputNames( expect, [ "rank", "ability" ], [ "ability", "rank" ] ) ).not.toThrow();
  } );

  it.each( [
    [ "repeated", [ "ability", "ability", "rank" ], [ "ability", "rank", "type" ] ],
    [ "extra duplicate", [ "ability", "rank", "rank" ], [ "ability", "rank" ] ],
    [ "missing", [ "ability" ], [ "ability", "rank" ] ],
    [ "unexpected", [ "ability", "type" ], [ "ability", "rank" ] ],
  ] )( "rejects %s input names", ( label, actual, expected ) => {
    expect( () => assertInputNames( expect, actual, expected ) ).toThrow();
  } );
} );
