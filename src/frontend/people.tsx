import React from "react";
import { Inline, Text, User } from "@forge/react";
import type { PagePeople } from "../twg";

/** "Who can fix this": the page's owners and main contributors, from Teamwork Graph. */
export function PeopleLine({ people }: { people?: PagePeople | undefined }) {
  if (!people) return null;
  const contributors = people.contributors.slice(0, 3);
  if (people.owners.length === 0 && contributors.length === 0) return null;
  return (
    <Inline space="space.100" alignBlock="center" shouldWrap>
      {people.owners.length > 0 && <Text size="small" color="color.text.subtle">Owner</Text>}
      {people.owners.map((p) => (
        <User key={p.accountId} accountId={p.accountId} />
      ))}
      {contributors.length > 0 && <Text size="small" color="color.text.subtle">Contributors</Text>}
      {contributors.map((p) => (
        <User key={p.accountId} accountId={p.accountId} />
      ))}
    </Inline>
  );
}
