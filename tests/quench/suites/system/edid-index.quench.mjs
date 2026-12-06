/**
 * Compares the cached EDID index with the reference implementation `getAllDocuments`.
 * @param {object} context  The Quench test context.
 */
export default ( context ) => {
  const { describe, it, expect, after } = context;
  const { getAllDocuments, getGlobalItemUuidsByEdid, invalidateEdidIndex } = ed4e.helpers.document;

  const TEMP_EDID = "edid-index-test-edid";
  const TEMP_NAMES = [ "edid-index-test-a", "edid-index-test-b", "edid-index-test-c" ];
  const spies = [];

  /**
   * Create a temporary world Item compendium.
   * @param {string} name  Name and label of the compendium.
   * @returns {Promise<CompendiumCollection>}  The new pack.
   */
  function createTempPack( name ) {
    return foundry.documents.collections.CompendiumCollection.createCompendium( {
      type: "Item", label: name, name,
    } );
  }

  /**
   * Create a talent with the given EDID in a pack.
   * @param {CompendiumCollection} pack  The pack.
   * @param {string} edid  The EDID.
   * @returns {Promise<Item>}  The created item.
   */
  function createTalent( pack, edid ) {
    return Item.create( { name: `Temp ${ edid }`, type: "talent", system: { edid } }, { pack: pack.collection } );
  }

  after( async () => {
    for ( const { pack, original } of spies ) pack.getIndex = original;
    for ( const name of TEMP_NAMES ) {
      const pack = game.packs.get( `world.${ name }` );
      if ( pack ) await pack.deleteCompendium();
    }
    invalidateEdidIndex();
  } );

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

    it( "uses the replacement's index after a compendium is replaced", async () => {
      const packA = await createTempPack( TEMP_NAMES[0] );
      const packB = await createTempPack( TEMP_NAMES[1] );
      await createTalent( packA, TEMP_EDID );
      await createTalent( packB, TEMP_EDID );

      const before = await getGlobalItemUuidsByEdid( TEMP_EDID, "talent" );
      expect( before ).to.have.length( 2 );

      await packA.deleteCompendium();
      await packB.duplicateCompendium( { label: TEMP_NAMES[0] } );

      const replacement = game.packs.get( `world.${ TEMP_NAMES[0] }` );
      expect( replacement, "replacement pack" ).to.exist;
      const after = await getGlobalItemUuidsByEdid( TEMP_EDID, "talent" );
      expect( after ).to.have.length( 2 );
      for ( const uuid of after ) {
        expect( await fromUuid( uuid ), uuid ).to.not.equal( null );
      }
      expect( after.some( uuid => uuid.startsWith( `Compendium.${ replacement.collection }.` ) ) ).to.equal( true );
    } ).timeout( 60000 );

    it( "reuses the cached index for an unchanged compendium", async () => {
      const pack = await createTempPack( TEMP_NAMES[2] );
      await createTalent( pack, TEMP_EDID );
      invalidateEdidIndex();

      const original = pack.getIndex;
      let calls = 0;
      /**
       * Counting wrapper around the original `getIndex`.
       * @param {...*} args  Arguments for `getIndex`.
       * @returns {Promise<Collection>}  The index.
       */
      pack.getIndex = function countingGetIndex( ...args ) {
        calls++;
        return original.apply( this, args );
      };
      spies.push( { pack, original } );

      for ( let i = 0; i < 10; i++ ) await getGlobalItemUuidsByEdid( TEMP_EDID, "talent" );
      await Promise.all( Array.from( { length: 10 }, () => getGlobalItemUuidsByEdid( TEMP_EDID, "talent" ) ) );
      expect( calls ).to.be.at.most( 1 );
    } ).timeout( 60000 );

    it( "sees a changed EDID of a compendium item", async () => {
      const pack = game.packs.get( `world.${ TEMP_NAMES[2] }` ) ?? await createTempPack( TEMP_NAMES[2] );
      const item = await createTalent( pack, "edid-index-test-old" );
      const hasUuid = async edid => ( await getGlobalItemUuidsByEdid( edid, "talent" ) ).includes( item.uuid );

      expect( await hasUuid( "edid-index-test-old" ) ).to.equal( true );
      await item.update( { "system.edid": "edid-index-test-new" } );
      expect( await hasUuid( "edid-index-test-old" ) ).to.equal( false );
      expect( await hasUuid( "edid-index-test-new" ) ).to.equal( true );
    } ).timeout( 60000 );
  } );
};
