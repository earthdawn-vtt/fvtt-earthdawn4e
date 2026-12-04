/**
 * Test Instructions
 * Exercise Earthdawn rolls through Foundry's public roll APIs. Verify parsed
 * terms, formula selection, and reconstruction of an evaluated Step and Karma roll.
 */
export default ( { describe, it, expect } ) => {
  const { Roll } = foundry.dice;
  const { NumericTerm, OperatorTerm, ParentheticalTerm } = foundry.dice.terms;
  const { EdRoll, getDice } = ed4e.dice;

  describe( "EdRoll integration", () => {
    it( "evaluates an Earthdawn roll assembled from parsed terms", () => {
      const roll = EdRoll.fromTerms( [
        new NumericTerm( { number: 2 } ),
        new OperatorTerm( { operator: "+" } ),
        new NumericTerm( { number: 3 } ),
      ] );

      expect( roll ).to.be.instanceOf( EdRoll );
      expect( roll.evaluateSync().total ).to.equal( 5 );
    } );

    it( "evaluates a nested formula with a dice pool through Foundry's roll factory", async () => {
      const roll = Roll.create( "(2 + max({3,5}kh, 4))" );

      expect( roll ).to.be.instanceOf( EdRoll );
      expect( ( await roll.evaluate( { allowInteractive: false } ) ).total ).to.equal( 7 );
    } );

    it( "uses a dummy roll even with a formula and Step", () => {
      const roll = new EdRoll( "4", {}, { _dummy: true, step: { total: 5 } } );

      expect( roll.isDummy ).to.be.true;
      expect( roll.evaluateSync().total ).to.equal( 1 );
    } );

    it( "uses a supplied formula before the Step", () => {
      const roll = new EdRoll( "4", {}, { step: { total: 5 } } );

      expect( roll.evaluateSync().total ).to.equal( 4 );
    } );

    it( "uses the Step when the formula is empty", () => {
      const roll = new EdRoll( "", {}, { step: { total: 5 } } );

      expect( roll.dice.map( die => die.faces ) ).to.deep.equal(
        new Roll( getDice( 5 ) ).dice.map( die => die.faces ),
      );
    } );

    it( "allows an empty roll before the factory attaches terms", () => {
      for ( const formula of [ "", undefined, null ] ) {
        const roll = new EdRoll( formula );

        expect( roll.formula ).to.equal( "" );
        expect( roll.terms ).to.be.empty;
      }
    } );

    it( "restores an evaluated Step and Karma roll with its dice groups and modifiers", async () => {
      const roll = new EdRoll( undefined, {}, {
        step:  { total: 8 },
        karma: { pointsUsed: 1, step: 4 },
      } );
      const expectedDice = [ ...new Roll( getDice( 8 ) ).dice, ...new Roll( getDice( 4 ) ).dice ];
      const dieShape = ( { number, faces } ) => ( { number, faces } );
      await roll.evaluate( { allowInteractive: false } );

      const restored = Roll.fromJSON( JSON.stringify( roll ) );

      expect( restored ).to.be.instanceOf( EdRoll );
      expect( restored.total ).to.equal( roll.total );
      expect( restored.options.step.total ).to.equal( 8 );
      expect( restored.options.karma.pointsUsed ).to.equal( 1 );
      const groups = restored.terms.filter( term => term instanceof ParentheticalTerm );
      expect( groups ).to.have.lengthOf( 2 );
      expect( groups.map( group => group.dice.map( dieShape ) ) ).to.deep.equal(
        roll.terms.filter( term => term instanceof ParentheticalTerm ).map( group => group.dice.map( dieShape ) ),
      );
      expect( restored.dice.map( dieShape ) ).to.deep.equal( expectedDice.map( dieShape ) );
      for ( const die of restored.dice ) {
        expect( die.modifiers.filter( modifier => modifier.toLowerCase() === "x" ) ).to.have.lengthOf( 1 );
      }
    } );
  } );
};
