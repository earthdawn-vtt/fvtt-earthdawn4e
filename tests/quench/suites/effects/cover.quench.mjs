/**
 * Test Instructions
 * Create temporary creature Actors and apply Cover directly and one level at a time.
 * Check that each Actor owns its effect, its requested level is stored, and higher
 * levels are capped. Delete the temporary Actors after each test.
 */
export default ( { describe, it, expect, afterEach } ) => {
  const actors = [];
  const coverId = "cover00000000000";

  const createActor = async () => {
    const actor = await Actor.implementation.create( {
      name: `Quench Cover ${ foundry.utils.randomID() }`,
      type: "creature",
    } );
    actors.push( actor );
    return actor;
  };

  const expectCover = ( actor, level ) => {
    const effects = actor.effects.filter( effect => effect.system.primary === "cover" );
    expect( effects ).to.have.lengthOf( 1 );
    const [ effect ] = effects;
    expect( effect.id ).to.equal( coverId );
    expect( effect.parent ).to.equal( actor );
    expect( effect.system.level ).to.equal( level );
    expect( effect.toObject().system.level ).to.equal( level );
    return effect;
  };

  describe( "Cover", () => {
    afterEach( async () => {
      if ( !actors.length ) return;
      await Actor.implementation.deleteDocuments( actors.map( actor => actor.id ) );
      actors.length = 0;
    } );

    it( "creates independent level 2 effects on fresh actors", async () => {
      const firstActor = await createActor();
      const secondActor = await createActor();

      await firstActor.toggleStatusEffect( "cover", { active: true, levels: 2 } );
      const firstEffect = expectCover( firstActor, 2 );

      await secondActor.toggleStatusEffect( "cover", { active: true, levels: 2 } );
      const secondEffect = expectCover( secondActor, 2 );

      expect( secondEffect.uuid ).not.to.equal( firstEffect.uuid );

      const effectClass = ActiveEffect.implementation;
      const worldEffects = await effectClass.database.get( effectClass, { query: { _id: coverId }, index: true }, game.user );
      expect( worldEffects ).to.have.lengthOf( 0 );
    } );

    it( "raises and lowers the same effect one level at a time", async () => {
      const actor = await createActor();

      await actor.toggleStatusEffect( "cover", { active: true } );
      const { uuid } = expectCover( actor, 1 );
      await actor.toggleStatusEffect( "cover", { active: true } );
      expect( expectCover( actor, 2 ).uuid ).to.equal( uuid );
      await actor.toggleStatusEffect( "cover", { active: false } );
      expect( expectCover( actor, 1 ).uuid ).to.equal( uuid );
      await actor.toggleStatusEffect( "cover", { active: false } );
      expect( actor.effects.has( coverId ) ).to.be.false;
    } );

    it( "caps the stored starting level", async () => {
      const actor = await createActor();

      await actor.toggleStatusEffect( "cover", { active: true, levels: 3 } );

      expectCover( actor, 2 );
    } );
  } );
};
