/**
 * Test Instructions
 * Edited constraint values are saved to a temporary World Item, read back from the
 * database, and displayed again. Untouched entries retain their original values.
 * Requirements and restrictions use the same knackAbility model and shared inputs.
 * The temporary Item is deleted after each test, including failed assertions.
 */
import { ConstraintData } from "../../../../module/data/common/restrict-require.mjs";
import { readInputValue, writeInputValue, assertInputNames } from "../../helpers/form-inputs.mjs";

const samples = {
  ability: [
    { ability: "talent-melee-weapons", rank: 5 },
    { ability: "talent-unarmed-combat", rank: 7 },
    { ability: "talent-avoid-blow", rank: 3 },
  ],
  attribute: [
    { attribute: "dex", value: 13 },
    { attribute: "str", value: 15 },
    { attribute: "per", value: 11 },
  ],
  class: [
    { class: "discipline-warrior", level: 4 },
    { class: "discipline-wizard", level: 6 },
    { class: "discipline-thief", level: 2 },
  ],
  language:  [ { language: "dwarf" }, { language: "human" }, { language: "ork" } ],
  namegiver: [ { namegiver: "namegiver-dwarf" }, { namegiver: "namegiver-human" }, { namegiver: "namegiver-ork" } ],
  relation:  [ { relation: "friend" }, { relation: "ally" }, { relation: "rival" } ],
  spell:     [ { spell: "spell-mind-dagger" }, { spell: "spell-earth-darts" }, { spell: "spell-astral-spear" } ],
};

/**
 * Render the saved Item entries through the shared constraint input partial.
 * @param {Item} item The knack document.
 * @param {string} keyPath The requirements or restrictions field.
 * @returns {Promise<HTMLFormElement>} The rendered form.
 */
async function renderForm( item, keyPath ) {
  const form = document.createElement( "form" );
  for ( const [ key, data ] of Object.entries( item.system[ keyPath ] ) ) {
    const html = await foundry.applications.handlebars.renderTemplate(
      "systems/ed4e/templates/form/input/base-constraint.hbs",
      { data, fields: data.schema.fields, fieldPath: "system." + keyPath + "." + key, config: CONFIG.ED4E },
    );
    form.insertAdjacentHTML( "beforeend", html );
  }
  return form;
}

/**
 * Check every editable field against its model value and reject missing or duplicate paths.
 * @param {Function} expect The Quench assertion helper.
 * @param {HTMLFormElement} form The rendered form.
 * @param {Item} item The knack document.
 * @param {string} keyPath The requirements or restrictions field.
 */
function checkInputs( expect, form, item, keyPath ) {
  const names = [];
  for ( const [ key, data ] of Object.entries( item.system[ keyPath ] ) ) {
    for ( const field of Object.values( data.schema.fields ) ) {
      if ( field.name === "type" ) continue;
      const name = "system." + keyPath + "." + key + "." + field.name;
      const input = form.elements.namedItem( name );
      expect( input, name ).to.exist;
      const value = data[ field.name ];
      expect( readInputValue( input ), name ).to.equal( typeof value === "boolean" ? value : String( value ) );
      names.push( name );
    }
  }
  assertInputNames( expect, Array.from( form.elements, input => input.name ), names );
}

/**
 * Register the generic constraint input form cases.
 * @param {object} context The Quench test context.
 */
export default ( { describe, it, expect } ) => {
  describe( "Constraint input forms", () => {
    for ( const keyPath of [ "requirements", "restrictions" ] ) {
      it( "saves edited " + keyPath + " to the database and displays them without changing other entries", async () => {
        expect( Object.keys( samples ) ).to.have.members( Object.keys( ConstraintData.TYPES ) );
        const entries = {};
        for ( const [ constraintType, [ initial, , other ] ] of Object.entries( samples ) ) {
          entries[ constraintType + "1" ] = { type: constraintType, ...initial };
          entries[ constraintType + "2" ] = { type: constraintType, ...other };
        }
        const ItemClass = Item.implementation;
        let item;
        try {
          item = await ItemClass.create( {
            name:   "Constraint form test",
            type:   "knackAbility",
            system: { [ keyPath ]: entries },
          } );
          expect( item, "temporary Item was created" ).to.exist;
          const form = await renderForm( item, keyPath );
          checkInputs( expect, form, item, keyPath );
          const expected = {};
          for ( const [ constraintType, [ , edited ] ] of Object.entries( samples ) ) {
            const key = constraintType + "1";
            const data = item.system[ keyPath ][ key ];
            const fields = Object.keys( data.schema.fields ).filter( name => name !== "type" );
            expect( Object.keys( edited ), constraintType ).to.have.members( fields );
            for ( const field of fields ) {
              const input = form.elements.namedItem( "system." + keyPath + "." + key + "." + field );
              writeInputValue( input, edited[ field ] );
            }
            expected[ key ] = { ...data.toObject(), ...edited };
            const otherKey = constraintType + "2";
            expected[ otherKey ] = item.system[ keyPath ][ otherKey ].toObject();
          }
          const submitted = new foundry.applications.ux.FormDataExtended( form ).object;
          await item.update( foundry.utils.expandObject( submitted ) );
          const stored = await ItemClass.database.get( ItemClass, {
            action:       "get",
            documentName: ItemClass.documentName,
            query:        { _id: item.id },
          } );
          expect( stored, "database query returns the saved Item" ).to.have.lengthOf( 1 );
          const reopened = stored[ 0 ];
          expect( reopened.id ).to.equal( item.id );
          expect( reopened, "database read constructs a fresh document" ).to.not.equal( item );
          for ( const [ key, data ] of Object.entries( expected ) ) {
            expect( reopened.system[ keyPath ][ key ].toObject(), key ).to.deep.equal( data );
          }
          checkInputs( expect, await renderForm( reopened, keyPath ), reopened, keyPath );
        } finally {
          if ( item ) await item.delete();
        }
      } );
    }
  } );
};
