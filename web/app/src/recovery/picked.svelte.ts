// The muscle that is open, and whether it was picked on the body or in the list. It opens where you tapped.
export const picked = $state<{ id: string | null; from: 'body' | 'list' }>({ id: null, from: 'body' });
export const pick = (id: string, from: 'body' | 'list') => { Object.assign(picked, picked.id === id && picked.from === from ? { id: null } : { id, from }); };
