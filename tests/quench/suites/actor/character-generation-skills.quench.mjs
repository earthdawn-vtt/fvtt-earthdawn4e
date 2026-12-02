/**
 * Test Instructions: Open the character creation wizard with duplicate skill ED-IDs
 * and two unassigned ED-IDs. Check the visible rows, assign and refund ranks, and
 * check the skills prepared for embedding and the language defaults after a reset.
 */

import CharacterGenerationPrompt from "../../../../module/applications/actor/character-generation-prompt.mjs";
import { reservedEdid } from "../../../../module/config/system.mjs";
import { getSetting } from "../../../../module/helpers/settings.mjs";

/**
 * Registers the character creation skill selection test.
 * @param {object} context - The Quench test context.
 * @param {Function} context.describe - Defines a test suite.
 * @param {Function} context.it - Defines a test case.
 * @param {Function} context.expect - Asserts the result.
 */
export default ( { describe, it, expect } ) => {
  describe( "Character creation skill selection", () => {
    it( "lists each assigned ED-ID once, preserves unassigned skills, and resets the selected language skills", async function () {
      this.timeout( 30_000 );

      const runId = foundry.utils.randomID().toLowerCase();
      const sharedEdid = "skill-test-" + runId;
      const speakEdid = getSetting( "edidLanguageSpeak" );
      const readWriteEdid = getSetting( "edidLanguageRW" );
      const skill = ( name, edid, skillType = "general", tier = "novice" ) => ( {
        name:   name + " " + runId,
        type:   "skill",
        system: { edid, skillType, tier },
      } );
      const worldItems = [];
      let pack;
      let prompt;

      try {
        worldItems.push( ...await Item.createDocuments( [
          skill( "World skill", sharedEdid ),
          skill( "Unassigned skill A", sharedEdid + "-a" ),
          skill( "Unassigned skill B", sharedEdid + "-b" ),
          skill( "Speak language", speakEdid ),
          skill( "Speak language copy", speakEdid ),
          skill( "Read and write language outside the available tier", readWriteEdid, "general", "journeyman" ),
          skill( "Read and write language", readWriteEdid ),
          skill( "Read and write language copy", readWriteEdid ),
        ] ) );
        const [ worldSkill, unassignedA, unassignedB, , , ineligibleLanguage ] = worldItems;
        await Item.updateDocuments( [ unassignedA, unassignedB ].map( item => ( {
          _id:           item.id,
          "system.edid": reservedEdid.DEFAULT,
        } ) ) );

        pack = await foundry.documents.collections.CompendiumCollection.createCompendium( {
          name:  "skill-test-" + runId,
          label: "Skill selection test " + runId,
          type:  "Item",
        } );
        const packedSkill = await Item.create( skill( "Packed skill", sharedEdid, "knowledge" ), { pack: pack.collection } );

        const { promise: opened, resolve, reject } = Promise.withResolvers();
        /** Captures the rendered wizard without submitting the form. */
        class TestPrompt extends CharacterGenerationPrompt {
          /** @inheritdoc */
          render( ...args ) {
            prompt = this;
            const rendered = super.render( ...args );
            rendered.then( resolve, reject );
            return rendered;
          }
        }
        TestPrompt.waitPrompt().catch( reject );
        await opened;

        const rankButton = ( uuid, action ) => prompt.element.querySelector(
          "[data-action=\"" + action + "\"][data-ability-uuid=\"" + uuid + "\"]"
        );
        expect( rankButton( worldSkill.uuid, "increaseAbility" ) ).to.exist;
        expect( rankButton( packedSkill.uuid, "increaseAbility" ) ).to.be.null;
        expect( rankButton( ineligibleLanguage.uuid, "increaseAbility" ) ).to.be.null;

        for ( const item of [ unassignedA, unassignedB ] ) {
          expect( item.system.edid ).to.equal( reservedEdid.DEFAULT );
          expect( rankButton( item.uuid, "increaseAbility" ) ).to.exist;
        }

        const generation = prompt.charGenData;
        const { speak, readWrite } = await generation.getLanguageDocuments();
        expect( await generation.getLanguageSkillRanks() ).to.deep.equal( { speak: 2, readWrite: 1 } );

        const languageRows = [ ...prompt.element.querySelectorAll( "[data-action=\"increaseAbility\"][data-ability-type=\"language\"]" ) ];
        expect( languageRows.map( button => button.dataset.abilityUuid ) ).to.have.members( [ speak.uuid, readWrite.uuid ] );

        const changeRank = async ( item, action ) => {
          const button = rankButton( item.uuid, action );
          expect( button ).to.exist;
          await prompt.options.actions[action].call( prompt, new MouseEvent( "click" ), button );
        };

        const startingPoints = generation.availableRanks.general;
        await changeRank( readWrite, "increaseAbility" );
        expect( ( await generation.getLanguageSkillRanks() ).readWrite ).to.equal( 2 );
        expect( generation.availableRanks.general ).to.equal( startingPoints - 1 );
        await changeRank( readWrite, "decreaseAbility" );
        expect( ( await generation.getLanguageSkillRanks() ).readWrite ).to.equal( 1 );
        expect( generation.availableRanks.general ).to.equal( startingPoints );

        for ( const item of [ worldSkill, unassignedA, unassignedB ] ) {
          await changeRank( item, "increaseAbility" );
        }

        const selected = ( await generation.abilityDocuments ).filter( item =>
          item.type === "skill" && item.system.level > 0
        );
        expect( selected.map( item => item.name ) ).to.have.members( [
          worldSkill.name, unassignedA.name, unassignedB.name, speak.name, readWrite.name,
        ] );
        expect( selected.filter( item => item.system.edid === sharedEdid ).map( item => item.system.level ) ).to.deep.equal( [ 1 ] );

        await generation.resetPoints( "skills" );
        await prompt.render();
        expect( generation.abilities.language ).to.deep.equal( { [speak.uuid]: 2, [readWrite.uuid]: 1 } );
        expect( generation.availableRanks.general ).to.equal( startingPoints );
        expect( rankButton( speak.uuid, "decreaseAbility" ) ).to.exist;
        expect( rankButton( readWrite.uuid, "decreaseAbility" ) ).to.exist;
      } finally {
        try {
          prompt?.resolve();
          await prompt?.close();
        } finally {
          await Promise.all( [
            Item.deleteDocuments( worldItems.map( item => item.id ) ),
            pack?.deleteCompendium(),
          ] );
        }
      }
    } );
  } );
};
