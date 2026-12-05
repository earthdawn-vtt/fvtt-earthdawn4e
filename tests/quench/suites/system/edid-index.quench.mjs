/**
 * Compares the cached EDID index with the reference implementation `getAllDocuments`.
 * @param {object} context  The Quench test context.
 */
export default ( context ) => {
  const { describe, it, expect } = context;
  const { getAllDocuments, getGlobalItemUuidsByEdid } = ed4e.helpers.document;

  /**
   * Collect all distinct (EDID, type) pairs from world items and Item packs.
   * @returns {Promise<{edid: string, type: string}[]>}  The pairs.
   */
  async function collectPairs() {
    const pairs = new Map();
    const add = ( edid, type ) => {
      if ( edid && type ) pairs.set( `${ type }|${ edid }`, { edid, type } );
    };
    game.items.forEach( item => add( item.system?.edid, item.type ) );
    for ( const pack of game.packs.filter( p => p.documentName === "Item" ) ) {
      const index = await pack.getIndex( { fields: [ "system.edid" ] } );
      index.forEach( entry => add( entry.system?.edid, entry.type ) );
    }
    return Array.from( pairs.values() );
  }

  /**
   * Reference lookup using the old implementation.
   * @param {string} edid  The EDID.
   * @param {string} type  The item type.
   * @returns {Promise<string[]>}  The UUIDs.
   */
  function reference( edid, type ) {
    return getAllDocuments(
      "Item", type, true, "OBSERVER", [ "system.edid" ], i => i.system.edid === edid
    );
  }

  /**
   * Check that new and reference lookups agree for every pair.
   * @returns {Promise<void>}
   */
  async function compareAll() {
    const pairs = await collectPairs();
    for ( const { edid, type } of pairs ) {
      const expected = await reference( edid, type );
      const actual = await getGlobalItemUuidsByEdid( edid, type );
      expect( actual, `${ type } ${ edid }` ).to.deep.equal( expected );
    }
  }

  /**
   * Time 150 lookups with the old and the new way.
   * @returns {Promise<{oldTime: number, newTime: number, count: number}>}  Durations in ms.
   */
  async function timeLookups() {
    const pairs = await collectPairs();
    const sample = Array.from( { length: 150 }, ( _, i ) => pairs[ i % Math.max( pairs.length, 1 ) ] )
      .filter( Boolean );

    const oldStart = performance.now();
    for ( const { edid, type } of sample ) await reference( edid, type );
    const oldTime = performance.now() - oldStart;

    const newStart = performance.now();
    for ( const { edid, type } of sample ) await getGlobalItemUuidsByEdid( edid, type );
    const newTime = performance.now() - newStart;

    console.info( `EDID lookup, ${ sample.length } lookups: old ${ oldTime.toFixed( 0 ) } ms, new ${ newTime.toFixed( 0 ) } ms` );
    return { oldTime, newTime, count: sample.length };
  }

  describe( "EDID index", () => {
    it( "returns the same UUIDs in the same order as getAllDocuments", async () => {
      await compareAll();
    } ).timeout( 600000 );

    it( "is not slower than getAllDocuments for 150 lookups", async () => {
      const { oldTime, newTime } = await timeLookups();
      expect( newTime ).to.be.at.most( oldTime );
    } ).timeout( 600000 );
  } );
};
