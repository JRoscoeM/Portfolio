// The app's shared state. It's one plain object so any module can read or update it.
// Nothing re-renders on its own: change something, then call the render function you need.

export const app = {
  state: null, // everything on screen: profile, habits, routines, exercises, workouts
  mode: null, // "owner" (signed in, saved to the server) or "guest" (saved to this browser)
  activeView: "today",
  activeWorkout: null, // in-progress session; lives only in memory until you finish it
};
