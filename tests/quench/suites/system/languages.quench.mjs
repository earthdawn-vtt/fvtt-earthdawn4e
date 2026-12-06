// Test Instructions
// Read the registered language field after Foundry localization and check its translated defaults.
// Change one returned default list and check that the next list is unaffected. No world settings are saved.

/**
 * Tests language setting defaults using the initialized Foundry runtime.
 * @param {object} context The Quench test context.
 */
export default ( context ) => {
  const { describe, it, expect } = context;
  describe( "Language setting defaults", () => {
    it( "uses translated language names", () => {
      const field = game.settings.settings.get( "ed4e.languages" ).type;
      const defaults = Array.from( field.getInitialValue( {} ) );
      const expected = [ "dwarf", "elf", "human", "obsidiman", "ork", "troll", "tskrang", "windling" ]
        .map( key => _loc( `ED.Languages.${key}` ) );

      expect( defaults ).to.have.members( expected );
      expect( defaults.some( value => value.startsWith( "ED.Languages." ) ) ).to.equal( false );
    } );

    it( "returns an independent default list each time", () => {
      const field = game.settings.settings.get( "ed4e.languages" ).type;
      const defaults = field.getInitialValue( {} );
      const expected = Array.from( defaults );

      defaults.push( "Custom language" );

      const nextDefaults = field.getInitialValue( {} );
      expect( nextDefaults ).not.to.equal( defaults );
      expect( Array.from( nextDefaults ) ).to.have.members( expected );
    } );
  } );
};
