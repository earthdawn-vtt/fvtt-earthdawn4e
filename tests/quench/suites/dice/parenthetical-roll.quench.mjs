/**
 * Test Instructions
 * Parse and evaluate nested Foundry rolls with Earthdawn registered, then
 * verify that Earthdawn Step and Karma dice still explode exactly once.
 */
export default ( { describe, it, expect } ) => {
  const { Roll } = foundry.dice;
  const { ParentheticalTerm } = foundry.dice.terms;
  const { EdRoll, getDice } = ed4e.dice;

  describe( "Parenthetical rolls", () => {
    it( "evaluates and restores a nested roll without Earthdawn Step data", () => {
      const roll = new Roll( "(2 + (3))" ).evaluateSync();
      const restored = Roll.fromJSON( JSON.stringify( roll ) );

      expect( roll.total ).to.equal( 5 );
      expect( restored.total ).to.equal( roll.total );
    } );

    it( "keeps the Step when the formula is empty", () => {
      const roll = new EdRoll( "", {}, { step: { total: 5 } } );

      expect( roll.dice.map( die => die.faces ) ).to.deep.equal(
        new Roll( getDice( 5 ) ).dice.map( die => die.faces ),
      );
    } );

    it( "keeps Step and Karma groups with one explosion modifier per die term", () => {
      const roll = new EdRoll( undefined, {}, {
        step:  { total: 8 },
        karma: { pointsUsed: 1, step: 4 },
      } );
      const groups = roll.terms.filter( term => term instanceof ParentheticalTerm );

      expect( groups ).to.have.lengthOf( 2 );
      const expectedDice = [ ...new Roll( getDice( 8 ) ).dice, ...new Roll( getDice( 4 ) ).dice ];
      const dieShape = ( { number, faces } ) => ( { number, faces } );
      expect( roll.dice.map( dieShape ) ).to.deep.equal( expectedDice.map( dieShape ) );
      for ( const die of roll.dice ) {
        expect( die.modifiers.filter( modifier => modifier.toLowerCase() === "x" ) ).to.have.lengthOf( 1 );
      }
    } );
  } );
};
