import edidIndexTests from "./edid-index.quench.mjs";
import languages from "./languages.quench.mjs";

/**
 * System test suite.
 * @param {object} context  The Quench test context.
 */
export default ( context ) => {
  const { describe, it, expect } = context;
  describe( "System", () => {
    it( "should be initialized", () => {
      expect( game.ed4e ).to.be.an( "object" );
    } );
  } );
  edidIndexTests( context );
  languages( context );
};
