// What people asked to add for everyone. Only for the people who check it. It is never kept on the phone: it isn't theirs.
import { call } from './api';
import { data } from './store.svelte';
import type { Review } from './types';

export const checking = $state<{ now: Review | null }>({ now: null });
export const toCheck = () => data.me?.can_review ? checking.now?.waiting.length || 0 : 0;

export async function fetchReview() {
  if (!data.me?.can_review) { checking.now = null; return; }
  const id = data.me.id;
  try {
    const got = await call('GET', '/v1/review');
    if (data.me?.id === id) checking.now = got;
  } catch (error) { console.warn('What people sent could not be fetched', error); } // the rest of the app doesn't wait for it
}
