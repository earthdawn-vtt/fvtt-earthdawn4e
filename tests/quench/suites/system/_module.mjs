import edidIndexTests from "./edid-index.quench.mjs";

/**
 * System test suite.
 * @param {object} context  The Quench test context.
 */
export default ( context ) => {
  const { describe, it, expect } = context;
  describe( "System", () => {
    it( "should be initialized", () => {
      // eslint-disable-next-line no-unused-expressions
      expect( game.ed4e ).to.exist;
    } );
  } );
  edidIndexTests( context );
};
