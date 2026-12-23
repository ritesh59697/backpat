// The page under the table: how it works, what the chain really holds, who sees what, limits.
import { Check, Minus } from "lucide-react";
import { Packet } from "../art/Packet";
import { Person } from "../art/Person";
import { short } from "../format";
import { isLocal, pointsPerPat } from "../lib/env";
import type { Meta } from "../lib/split";

const readers = ["You", "Teammates", "Who paid", "Everyone else"];
const access: [string, boolean, boolean, boolean, boolean][] = [
  ["Your points, once sealed", false, false, false, false],
  ["Whether your ballot added up", true, false, false, false],
  ["Your payout", true, false, false, false],
  ["The prize, the seats, who has voted", true, true, true, true],
];

export function Story({ meta }: { meta: Meta }) {
  return (
    <>
      <section className="band how" id="how">
        <h2>
          You feel the pat. <span>You never see the hand.</span>
        </h2>
        <ol className="steps">
          <li>
            <div className="scene pats">
              <Person look={0} prints={7} />
            </div>
            <h3>Pat some backs</h3>
            <p>You get {meta.points} points for your teammates and none for yourself. One tap is a pat worth {pointsPerPat}. Use the slider to be exact.</p>
          </li>
          <li>
            <div className="scene pile">
              <Packet size={170} />
              <Packet size={170} />
              <Packet size={170} />
              <Packet size={170} />
            </div>
            <h3>Seal it</h3>
            <p>Your browser encrypts the points before they leave it. The contract checks that they add up to {meta.points} without opening them.</p>
          </li>
          <li>
            <div className="scene payday">
              <Person look={3} prints={3} />
              <Packet open size={150} />
            </div>
            <h3>Payday</h3>
            <p>The points are added while still encrypted. Everyone gets their share in confidential test USDC and opens only their own.</p>
          </li>
        </ol>
      </section>

      <section className="band chain" aria-labelledby="chain-title">
        <h2 id="chain-title">Nobody can open a ballot</h2>
        <div className="chain-text">
          <p>
            Every number of points is kept as a code. No wallet has permission to open one. Not a teammate, not the person who put in the prize, not
            us.
          </p>
          <p>
            <a href="#table">Go to the table</a> and turn on "What the chain sees" to look at the live codes.
          </p>
          {isLocal && (
            <p className="local">
              You are on a local copy for development. It follows the same permission rules, but only the public testnet really encrypts.
            </p>
          )}
        </div>
      </section>

      <section className="band who-sees" id="who">
        <h2>
          Who sees what
        </h2>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <td />
                {readers.map((h) => (
                  <th key={h} scope="col">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {access.map(([what, ...cells]) => (
                <tr key={what}>
                  <th scope="row">{what}</th>
                  {cells.map((yes, i) => (
                    <td key={i} data-who={`${readers[i]}:`} className={yes ? "yes" : "no"}>
                      {yes ? <Check size={20} aria-hidden /> : <Minus size={20} aria-hidden />}
                      <span>{yes ? "Yes" : "No"}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="aside">
          One exception. The payout token belongs to its issuer, who may name observers that can read payment amounts, never ballots. Observers right now:{" "}
          <strong>
            {meta.observers === null ? "none, this is a stand in token" : meta.observers.length === 0 ? "none" : meta.observers.map(short).join(", ")}
          </strong>
        </p>
      </section>

      <section className="band limits" id="limits">
        <h2>
          What it can’t do
        </h2>
        <ul>
          <li>
            <h3>It can’t stop a deal between friends</h3>
            <p>Two people can agree over lunch to swap points. Backpat only makes sure nobody can check.</p>
          </li>
          <li>
            <h3>Small teams can compare notes</h3>
            <p>
              In a team of {meta.minMembers}, two people who show each other everything can work out the third ballot. The more people vote, the better each one is hidden.
            </p>
          </li>
          <li>
            <h3>It needs {meta.minBallots} ballots</h3>
            <p>With fewer, a payout would give a ballot away, so the prize splits equally. In a team of {meta.minMembers} everyone has to vote.</p>
          </li>
          <li>
            <h3>Cashing out shows the amount</h3>
            <p>Your payout is private while it stays a confidential token. Turning it into plain USDC puts the number on the chain.</p>
          </li>
        </ul>
      </section>

      <section className="closing">
        <h2>Your team did the work. Let them say so.</h2>
        <a className="btn" href="#/new">
          Set up a table
        </a>
      </section>
    </>
  );
}
