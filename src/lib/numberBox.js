// A number box holding something the browser cannot read ("16e") reports an
// empty value. Taken as typed, that would clear the number: for places it would
// open registration to everybody. Nothing changes until it reads as a number,
// and a box the person really emptied still says so.
export const onNumberTyped = (set) => (event) => {
  if (event.target.validity?.badInput) return;
  set(event.target.value);
};
