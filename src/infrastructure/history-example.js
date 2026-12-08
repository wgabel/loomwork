/** Fictional dated history for the navigation experiment. Never stored in a user's workspace. */
export const exampleHistory=Object.freeze([
  {id:'example-note-1',day:'2026-12-02',time:'09:30',title:'Kickoff',kind:'meeting',body:'Discussed goals and agreed to review the integration requirements.'},
  {id:'example-note-2',day:'2026-12-04',time:'10:00',title:'Support consultation',kind:'meeting',body:'Reviewed support options and clarified the escalation path.'},
  {id:'example-note-3',day:'2026-12-07',time:'11:00',title:'Release approved',kind:'decision',body:'Agreed on the proposed release scope.'},
  {id:'example-note-4',day:'2026-12-08',time:'09:30',title:'Project sync',kind:'meeting',body:'Authentication still needs investigation. The infrastructure team will check configuration.'},
  {id:'example-note-5',day:'2026-12-08',time:'13:00',title:'Technical discussion',kind:'meeting',body:'Reviewed integration and deployment configuration.'},
  {id:'example-note-6',day:'2026-12-08',time:'15:45',title:'Check CDN headers',kind:'note',body:'Verify the cache headers in preproduction before the next release.'}
].map(Object.freeze));
