/**
 * Demo mode fixtures. Fictional people at a fictional school; never written
 * to the database and never mixed with real data. Every demo screen shows a
 * "Demo" badge.
 */
import { rankRows } from '@/core/points';

export const DEMO_SCHOOL = 'Hartwell College (fictional)';

export interface DemoUser {
  id: string;
  name: string;
  username: string;
  goal: string;
  points: number;
  sessions: number;
  focus_seconds: number;
  streak: number;
}

export const DEMO_USERS: DemoUser[] = [
  { id: 'demo-maya', name: 'Maya Okafor', username: 'maya', goal: 'Orgo problem set 6', points: 410, sessions: 14, focus_seconds: 14 * 50 * 60, streak: 6 },
  { id: 'demo-theo', name: 'Theo Lindqvist', username: 'theo', goal: 'Read ch. 9–10, Econ', points: 365, sessions: 12, focus_seconds: 12 * 50 * 60, streak: 4 },
  { id: 'demo-priya', name: 'Priya Raman', username: 'priya', goal: 'Thesis lit review, 2 pages', points: 520, sessions: 17, focus_seconds: 17 * 50 * 60, streak: 9 },
  { id: 'demo-sam', name: 'Sam Whitaker', username: 'sam', goal: 'Anki: 200 cards', points: 190, sessions: 7, focus_seconds: 7 * 25 * 60, streak: 2 },
  { id: 'demo-jules', name: 'Jules Moreau', username: 'jules', goal: 'Stats lab write-up', points: 275, sessions: 9, focus_seconds: 9 * 50 * 60, streak: 3 },
];

export const DEMO_ME_ID = 'demo-you';

export interface DemoChallenge {
  id: string;
  title: string;
  format: string;
  verification: string;
  deadlineDays: number;
  reward: number;
  people: string[];
  progress: string;
}

export const DEMO_CHALLENGES: DemoChallenge[] = [
  { id: 'c1', title: 'Ten hours before midterms', format: 'Group', verification: 'Tracked focus time', deadlineDays: 5, reward: 100, people: ['demo-maya', 'demo-priya', 'demo-theo'], progress: '6h 40m of 10h' },
  { id: 'c2', title: 'Finish the stats lab first', format: 'Head to head', verification: 'Photo proof, group vote', deadlineDays: 2, reward: 60, people: ['demo-jules', 'demo-sam'], progress: 'Jules submitted proof, 1 of 2 votes' },
  { id: 'c3', title: 'Seven-day streak', format: 'Streak', verification: 'Tracked study days', deadlineDays: 3, reward: 50, people: ['demo-priya'], progress: '4 of 7 days' },
];

export const DEMO_NOTIFICATIONS = [
  { id: 'n1', text: 'Priya Raman started a session in “Orgo Lock-In”. Join in.', ago: '2m' },
  { id: 'n2', text: 'Jules Moreau submitted proof for “Finish the stats lab first”. Your vote is needed.', ago: '24m' },
  { id: 'n3', text: 'Theo Lindqvist accepted your friend request.', ago: '1h' },
  { id: 'n4', text: 'You earned an achievement: First session.', ago: 'yesterday' },
];

export const DEMO_LINES = [
  { id: 'l1', who: 'Priya', text: 'started a 50m session', ago: '3m' },
  { id: 'l2', who: 'Maya', text: 'locked 4 distracting apps', ago: '3m' },
  { id: 'l3', who: 'Theo', text: 'joined the session', ago: '2m' },
  { id: 'l4', who: 'Sam', text: 'on flashcards, send help', ago: '1m' },
];

export function demoLeaderboard(myPoints: number, mySessions: number, myFocus: number) {
  return rankRows([
    ...DEMO_USERS.map((u) => ({ user_id: u.id, name: u.name, points: u.points, sessions: u.sessions, focus_seconds: u.focus_seconds })),
    { user_id: DEMO_ME_ID, name: 'You', points: myPoints, sessions: mySessions, focus_seconds: myFocus },
  ]);
}
