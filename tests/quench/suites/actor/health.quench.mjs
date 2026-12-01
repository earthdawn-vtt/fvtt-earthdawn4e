// Test Instructions
// In a development world with Quench, load tests/quench/index.mjs for this session
// and run the ED4E: Health batch. Use real in-memory Actor, Item, and Effect models
// to equip blood items, apply/disable effects, and recalculate health ratings.
// No documents are saved to the world. Do not add a production startup import.

import { SYSTEM_TYPES } from "../../../../module/constants/constants.mjs";

const disciplineId = foundry.utils.randomID();
const equipmentId = foundry.utils.randomID();
const pathId = foundry.utils.randomID();
const unconsciousId = foundry.utils.randomID();
const deathId = foundry.utils.randomID();
const bloodId = foundry.utils.randomID();

/**
 * Build fresh source data for the real embedded Items.
 * @returns {object[]} The item sources.
 */
function healthItems() {
  return [
    { _id: disciplineId, name: "Health Discipline", type: SYSTEM_TYPES.Item.discipline, system: { level: 3, durability: 5 } },
    { _id: equipmentId, name: "Blood Charm", type: SYSTEM_TYPES.Item.equipment, system: { itemStatus: "carried", bloodMagicDamage: 3 } },
  ];
}

/**
 * Build an actor-owned effect using the system's native change schema.
 * @param {string} id Effect ID.
 * @param {string} field Health field to modify.
 * @param {number} value Modifier.
 * @param {string} [type="add"] Change operation.
 * @returns {object} The effect source.
 */
function healthEffect( id, field, value, type = "add" ) {
  return {
    _id:      id, name:     `Health ${field}`, type:     SYSTEM_TYPES.ActiveEffect.eae, disabled: false,
    system:   { changes: [ { key: `system.characteristics.health.${field}`, type, value: String( value ) } ] },
  };
}

/**
 * Rebuild a standalone actor from changed source data without a database update.
 * @param {Actor} actor The test actor.
 * @param {object} changes Source changes.
 */
function refreshActor( actor, changes ) {
  // updateSource merges embedded collections; explicitly remove omitted documents locally.
  for ( const key of [ "items", "effects" ] ) {
    if ( !changes[key] ) continue;
    const retainedIds = new Set( changes[key].map( source => source._id ) );
    for ( const id of actor[key].keys() ) {
      if ( !retainedIds.has( id ) ) actor[key].delete( id, { modifySource: true } );
    }
  }
  actor.updateSource( changes );
  actor.reset();
}

/**
 * PC health integration suite with native item preparation and effect application.
 * @param {object} context Quench assertions and test registration.
 */
export default ( { describe, it, expect } ) => {
  const makeActor = items => new Actor.implementation( {
    name:   "Health Integration PC", type:   SYSTEM_TYPES.Actor.pc,
    system: { attributes: { tou: { initialValue: 14 } } }, items:  foundry.utils.deepClone( items ),
  } );
  const checkHealth = ( actor, unconscious, death, bloodDamage ) => {
    const health = actor.system.characteristics.health;
    expect( actor.invalid ).to.equal( false );
    expect( health.unconscious ).to.equal( unconscious );
    expect( health.death ).to.equal( death );
    expect( health.bloodMagic.damage ).to.equal( bloodDamage );
  };

  describe( "PC health from items and effects", () => {
    it( "recalculates health when blood equipment is equipped and removed alongside a Path", () => {
      const items = healthItems();
      const actor = makeActor( items );
      checkHealth( actor, 43, 52, 0 );

      items[1].system.itemStatus = "equipped";
      refreshActor( actor, { items: foundry.utils.deepClone( items ) } );
      expect( actor.items.get( equipmentId ).system.equipped ).to.equal( true );
      checkHealth( actor, 40, 49, 3 );

      items.push( { _id: pathId, name: "Blood Path", type: SYSTEM_TYPES.Item.path, system: { bloodMagicDamage: 2 } } );
      refreshActor( actor, { items: foundry.utils.deepClone( items ) } );
      checkHealth( actor, 38, 47, 5 );

      items[1].system.itemStatus = "carried";
      refreshActor( actor, { items: foundry.utils.deepClone( items ) } );
      checkHealth( actor, 41, 50, 2 );

      items.pop();
      refreshActor( actor, { items: foundry.utils.deepClone( items ) } );
      checkHealth( actor, 43, 52, 0 );
      actor.reset();
      checkHealth( actor, 43, 52, 0 );
    } );

    it( "applies separate rating effects and blood costs through their native phases", () => {
      const items = healthItems();
      items[1].system.itemStatus = "equipped";
      const actor = makeActor( items );
      checkHealth( actor, 40, 49, 3 );
      const effects = [ healthEffect( unconsciousId, "unconscious", 4 ) ];
      refreshActor( actor, { effects: foundry.utils.deepClone( effects ) } );
      expect( actor.effects.get( unconsciousId ).system.changes[0].phase ).to.equal( "derived" );
      checkHealth( actor, 44, 49, 3 );

      effects.push( healthEffect( deathId, "death", 2 ) );
      refreshActor( actor, { effects: foundry.utils.deepClone( effects ) } );
      expect( actor.effects.get( deathId ).system.changes[0].phase ).to.equal( "final" );
      checkHealth( actor, 44, 51, 3 );

      effects.push( healthEffect( bloodId, "bloodMagic.damage", 2 ) );
      refreshActor( actor, { effects: foundry.utils.deepClone( effects ) } );
      checkHealth( actor, 42, 49, 5 );
      actor.reset();
      checkHealth( actor, 42, 49, 5 );

      effects[0].disabled = true;
      refreshActor( actor, { effects: foundry.utils.deepClone( effects ) } );
      checkHealth( actor, 38, 49, 5 );
      effects[2].disabled = true;
      refreshActor( actor, { effects: foundry.utils.deepClone( effects ) } );
      checkHealth( actor, 40, 51, 3 );
      refreshActor( actor, { effects: [] } );
      checkHealth( actor, 40, 49, 3 );
    } );

    it( "uses an overridden blood damage total for both ratings", () => {
      const items = healthItems();
      items[1].system.itemStatus = "equipped";
      const actor = makeActor( items );
      refreshActor( actor, { effects: [ healthEffect( bloodId, "bloodMagic.damage", 1, "override" ) ] } );
      checkHealth( actor, 42, 51, 1 );
      refreshActor( actor, { effects: [] } );
      checkHealth( actor, 40, 49, 3 );
    } );

    it( "combines mixed-discipline durability with an initial-phase durability bonus", () => {
      const items = healthItems();
      items[1].system.itemStatus = "equipped";
      items.push( { _id:    foundry.utils.randomID(), name:   "Second Discipline", type:   SYSTEM_TYPES.Item.discipline,
        system: { level: 5, durability: 3, order: 2 } } );
      const actor = makeActor( items );
      checkHealth( actor, 46, 57, 3 );
      const effect = {
        _id:    bloodId, name:   "Durability Bonus", type:   SYSTEM_TYPES.ActiveEffect.eae,
        system: { changes: [ { key: "system.durabilityBonus", type: "add", value: "2" } ] },
      };
      refreshActor( actor, { effects: [ effect ] } );
      expect( actor.system.durabilityBonus ).to.equal( 2 );
      checkHealth( actor, 52, 63, 3 );
    } );
  } );
};
