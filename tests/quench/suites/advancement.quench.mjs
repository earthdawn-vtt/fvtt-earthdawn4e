import ClassAdvancementDialog from "../../../module/applications/advancement/class-advancement.mjs";
import LearnSpellPrompt from "../../../module/applications/advancement/learn-spell.mjs";

/**
 * Advance a test Actor through the original dialogs and item-learning workflow.
 * Check that the chosen option, circle abilities and spells are added, and other spells are not.
 * Dialog actions are limited to this test's Actor; its hooks, dialogs and documents are cleaned up afterward.
 * @param {object} context The Quench test context.
 */
export default ( { describe, it, expect } ) => {
  describe( "Circle advancement", () => {
    for ( const count of [ 1, 2 ] ) {
      it( `adds the selected option, circle abilities and ${count} selected spells to the Actor`, async function() {
        this.timeout( 60000 );
        const sources = [];
        const failures = [];
        const applications = new Set();
        const renderHooks = new Set();
        const timers = new Set();
        const prefix = `quench-${foundry.utils.randomID().toLowerCase()}`;
        let actor;
        let workflow;
        let promptHook;
        let cancelled = false;
        let rejectAutomation;
        const automationFailure = new Promise( ( _, reject ) => { rejectAutomation = reject; } );
        let timeout;

        // Run actions after rendering finishes, and forward asynchronous failures to the test.
        const schedule = action => {
          const timer = setTimeout( () => {
            timers.delete( timer );
            Promise.resolve().then( action ).catch( rejectAutomation );
          }, 0 );
          timers.add( timer );
        };
        const nextRender = match => new Promise( resolve => {
          const id = Hooks.on( "renderClassAdvancementDialog", ( app, element ) => {
            if ( app.actor !== actor || !match( app ) ) return;
            Hooks.off( "renderClassAdvancementDialog", id );
            renderHooks.delete( id );
            applications.add( app );
            schedule( () => resolve( { app, element } ) );
          } );
          renderHooks.add( id );
        } );

        try {
          for ( const name of [ "Circle ability", "Optional ability", "Free ability" ] ) {
            sources.push( await Item.create( {
              name:   `Quench ${name}`,
              type:   "talent",
              system: { edid: `${prefix}-${name.toLowerCase().replaceAll( " ", "-" )}`, level: 1 },
            } ) );
          }
          const [ circleAbility, optionalAbility, freeAbility ] = sources;
          await circleAbility.update( {
            "system.rollType":                                  "threadWeaving",
            "system.rollTypeDetails.threadWeaving.castingType": "wizardry",
          } );
          const spells = [];
          for ( let index = 0; index < ( count === 1 ? 1 : 3 ); index++ ) {
            const spell = await Item.create( {
              name:   `Quench spell ${index + 1}`,
              type:   "spell",
              system: { edid: `${prefix}-spell-${index + 1}`, level: 1, spellcastingType: "wizardry" },
            } );
            sources.push( spell );
            spells.push( spell );
          }
          const chosenSpells = spells.slice( 0, count );
          actor = await Actor.create( { name: "Quench circle advancement", type: "character" } );
          const [ discipline ] = await actor.createEmbeddedDocuments( "Item", [ {
            name:   "Quench discipline",
            type:   "discipline",
            system: {
              edid:        `${prefix}-discipline`,
              level:       1,
              advancement: {
                abilityOptions: { novice: [ optionalAbility.uuid ] },
                levels:         {
                  1: { identifier: "circle-1", level: 1, tier: "novice" },
                  2: {
                    identifier:   "circle-2", level:        2, tier:         "novice", resourceStep: 4,
                    abilities:    { class: [ circleAbility.uuid ], free: [ freeAbility.uuid ], special: [] },
                  },
                },
              },
            },
          } ] );

          // Observe only this Actor's original prompts; other workflows retain their normal methods and UI.
          promptHook = Hooks.on( "renderApplicationV2", ( app, element ) => {
            if ( app.actor !== actor || !( app instanceof ClassAdvancementDialog || app instanceof LearnSpellPrompt ) ) return;
            applications.add( app );
            if ( cancelled ) {
              schedule( () => app.close() );
            } else if ( app instanceof LearnSpellPrompt ) {
              schedule( async () => {
                if ( cancelled ) return;
                expect( chosenSpells.map( spell => spell.uuid ) ).to.include( app.spell.uuid );
                const button = element.querySelector( "[data-action=free]" );
                expect( button, "The spell learning dialog must offer free learning." ).to.exist;
                await app.options.actions.free.call( app, new Event( "click" ), button );
              } );
            }
          } );

          const scenario = async () => {
            const opened = nextRender( app => app.classItem === discipline );
            workflow = discipline.system.increase();
            workflow.catch( rejectAutomation );
            const { app: dialog } = await opened;
            if ( cancelled ) return;
            const form = dialog.form;
            const chosenUuids = new Set( [ optionalAbility.uuid, ...chosenSpells.map( spell => spell.uuid ) ] );
            for ( const uuid of chosenUuids ) {
              expect( Array.from( form.elements ).some( input => input.value === uuid ), `Missing choice ${uuid}` )
                .to.equal( true );
            }
            for ( const input of form.querySelectorAll( "input[name=selectedOption], input[name=selectedSpells]" ) ) {
              input.checked = chosenUuids.has( input.value );
            }
            const submitted = nextRender( app => app === dialog );
            await dialog.submit();
            await submitted;
            if ( cancelled ) return;
            await dialog.options.actions.complete.call( dialog, new Event( "click" ), dialog.element );
            await workflow;

            expect( discipline.system.level ).to.equal( 2 );
            const expected = [ circleAbility, optionalAbility, freeAbility, ...chosenSpells ];
            const learnedItems = actor.items.filter( item => item.id !== discipline.id );
            expect( learnedItems.map( item => item.system.edid ) ).to.have.members(
              expected.map( item => item.system.edid )
            );
            expect( learnedItems.length ).to.equal( expected.length );
            expect( actor.itemTypes.spell.length ).to.equal( count );
            expect( actor.items.find( item => item.system.edid === optionalAbility.system.edid ).system.talentCategory )
              .to.equal( "optional" );
            expect( actor.items.find( item => item.system.edid === freeAbility.system.edid ).system.level )
              .to.equal( 2 );
          };
          timeout = setTimeout( () => rejectAutomation( new Error( "Circle advancement dialogs did not finish." ) ), 30000 );
          await Promise.race( [ scenario(), automationFailure ] );
        } catch ( error ) {
          failures.push( error );
        } finally {
          const cleanup = async () => {
            cancelled = true;
            clearTimeout( timeout );
            for ( const id of renderHooks ) Hooks.off( "renderClassAdvancementDialog", id );
            for ( const timer of timers ) clearTimeout( timer );
            let drainTimer;
            try {
            // Cancel our prompt results even if rendering failed before a render hook could observe them.
              for ( const Prompt of [ ClassAdvancementDialog, LearnSpellPrompt ] ) {
                for ( const app of Prompt.instances() ) if ( actor && app.actor === actor ) applications.add( app );
              }
              for ( const app of applications ) {
                app.resolve?.( app instanceof ClassAdvancementDialog ? { proceed: false } : "cancel" );
              }
              const closing = Promise.allSettled( Array.from( applications, async app => app.close() ) );
              const drained = await Promise.race( [
                Promise.all( [ workflow?.catch( () => {} ), closing ] ).then( ( [ , results ] ) => results ),
                new Promise( resolve => { drainTimer = setTimeout( () => resolve( null ), 5000 ); } ),
              ] );
              if ( drained === null ) {
                const retained = [ actor?.uuid, ...sources.map( item => item.uuid ) ].filter( Boolean );
                throw new Error( `Workflow cleanup did not finish; retained test documents: ${retained.join( ", " )}` );
              }
              try {
                await actor?.delete();
              } finally {
                await Item.deleteDocuments( sources.map( item => item.id ) );
              }
              const closeErrors = drained.filter( result => result.status === "rejected" ).map( result => result.reason );
              if ( closeErrors.length ) throw new AggregateError( closeErrors, "Test dialogs could not all be closed." );
            } finally {
              clearTimeout( drainTimer );
              if ( promptHook !== undefined ) Hooks.off( "renderApplicationV2", promptHook );
              for ( const timer of timers ) clearTimeout( timer );
            }
          };
          await cleanup().catch( error => failures.push( error ) );
        }
        if ( failures.length ) throw new AggregateError( failures, failures.map( error => error.message ).join( "\n" ) );
      } );
    }
  } );
};
