// Every new account and guest on Slatebox Cloud, once, by the device it was first seen on, under the source that brought it
// (growth.mjs): a side count of the funnel's own rows, so what is unknown is said as unknown. Pure.
export const NEW_PEOPLE_STEPS = Object.freeze(['new-account', 'new-guest'])
export const NEW_PEOPLE_DEVICES = Object.freeze({ desktop: 'Computer', phone: 'Phone', tablet: 'Tablet', unknown: 'Unknown' })
export const newPeopleKind = (device) => (Object.hasOwn(NEW_PEOPLE_DEVICES, String(device)) ? device : 'unknown')
