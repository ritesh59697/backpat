import "@fontsource-variable/gabarito/index.css";
import "@fontsource-variable/spline-sans-mono/wght.css";
import { useCallback, useEffect, useState } from "react";
import { GitHub } from "./art/GitHub";
import { Hand } from "./art/Hand";
import { Notice } from "./components/Bits";
import { Create } from "./components/Create";
import { Story } from "./components/Story";
import { Bench, Table } from "./components/Table";
import { money } from "./format";
import { deployment } from "./lib/contracts";
import { chain, chainLabel, explorerUrl, repoUrl } from "./lib/env";
import { loadMeta, type Meta, reason, type Split } from "./lib/split";
import { useTable } from "./lib/useTable";

type Route = { page: "home" | "new" } | { page: "split"; id: bigint };

const readRoute = (): Route => {
  const hash = window.location.hash;
  const match = hash.match(/^#\/split\/(\d+)$/);
  if (match) return { page: "split", id: BigInt(match[1]!) };
  return { page: hash === "#/new" ? "new" : "home" };
};

export function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<Route>(readRoute);

  const load = useCallback(() => {
    if (!deployment) return setError(`Backpat is not on ${chain.name} yet.`);
    setError(null);
    loadMeta().then(setMeta, (e) => setError(reason(e)));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      if (window.location.hash.startsWith("#/")) window.scrollTo(0, 0);
      else requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView());
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    const titles = { home: "Backpat. Split a prize without the awkward talk", new: "New table. Backpat", split: "Your table. Backpat" };
    document.title = titles[route.page];
  }, [route.page]);

  const waiting = (
    <Bench n={4}>
      {error ? (
        <Notice
          title="We cannot reach the table"
          actions={
            deployment && (
              <button className="btn" onClick={load}>
                Try again
              </button>
            )
          }
        >
          {error}
        </Notice>
      ) : (
        <div className="row busy">
          <Hand size={44} className="patting" />
          <h3>Setting the table…</h3>
        </div>
      )}
    </Bench>
  );

  return (
    <>
      <a className="skip" href="#table" onClick={(e) => (e.preventDefault(), document.getElementById("table")?.focus())}>
        Skip to the table
      </a>
      <header className="top">
        <a className="brand" href="#/" aria-label="Backpat, home">
          <Hand size={30} /> Backpat
        </a>
        <nav aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#who">Who sees what</a>
          <a href="#limits">Limits</a>
        </nav>
        <span className="net">
          Test money<span>, {chainLabel}</span>
        </span>
        <a className="code" href={repoUrl} target="_blank" rel="noreferrer" aria-label="Backpat code on GitHub">
          <GitHub /> <span>GitHub</span>
        </a>
        <a className="btn quiet compact" href="#/new">
          New table
        </a>
      </header>

      <main>
        {route.page === "home" && <Home meta={meta} waiting={waiting} />}
        {route.page === "split" && <Real key={String(route.id)} meta={meta} id={route.id} waiting={waiting} />}
        {route.page === "new" && (
          <div className="room" id="table" tabIndex={-1}>
            <div className="intro slim">
              <h1>Seat your team</h1>
              <p>Add each wallet, put in the prize, share the link. The prize is locked in before anyone votes, so it is real.</p>
            </div>
            {meta ? <Create meta={meta} /> : waiting}
          </div>
        )}
      </main>

      <footer className="foot">
        <Hand size={40} />
        <p>
          <strong>Backpat</strong> runs on {chainLabel === "BNB testnet" ? "BNB Smart Chain testnet" : "a local test chain"} with test money. Built with
          the Zama Protocol. Self reviewed, not audited.
        </p>
        <span className="links">
          <a href={repoUrl} target="_blank" rel="noreferrer">
            Code on GitHub
          </a>
          {meta && explorerUrl && (
            <a href={`${explorerUrl}/address/${meta.app}`} target="_blank" rel="noreferrer">
              See the contract
            </a>
          )}
        </span>
      </footer>
    </>
  );
}

function Home({ meta, waiting }: { meta: Meta | null; waiting: React.ReactNode }) {
  const intro = (prize?: React.ReactNode) => (
    <div className="intro">
      <h1>
        <span className="wide">Split the prize together.</span> <span className="wide">Nobody sees who gave what.</span>
        <span className="phone">Split the prize</span> <span className="phone">by secret vote.</span>
      </h1>
      <p>{prize ?? "The prize pays itself out."} Your teammates decide your share in secret.</p>
    </div>
  );
  if (!meta)
    return (
      <div className="room" id="table" tabIndex={-1}>
        {intro()}
        {waiting}
      </div>
    );
  return <HomeReady meta={meta} intro={intro} />;
}

function HomeReady({ meta, intro }: { meta: Meta; intro: (prize?: React.ReactNode) => React.ReactNode }) {
  const t = useTable(meta, null);
  return (
    <>
      <div className="room" id="table" tabIndex={-1}>
        {intro(t.split ? <Pot meta={meta} split={t.split} /> : undefined)}
        <Table meta={meta} t={t} />
      </div>
      <Story meta={meta} />
    </>
  );
}

/** The prize on this table, read from the contract. */
function Pot({ meta, split }: { meta: Meta; split: Split }) {
  return (
    <>
      <strong>{money(meta, split.prize)} test USDC</strong> {split.paid ? "was paid out." : "is on the table."}
    </>
  );
}

function Real({ meta, id, waiting }: { meta: Meta | null; id: bigint; waiting: React.ReactNode }) {
  return (
    <div className="room" id="table" tabIndex={-1}>
      <div className="intro slim">
        <h1>Table {String(id)}</h1>
        <p>Everyone gives points in secret. Nobody sees who gave what.</p>
      </div>
      {meta ? <RealReady meta={meta} id={id} /> : waiting}
    </div>
  );
}

function RealReady({ meta, id }: { meta: Meta; id: bigint }) {
  return <Table meta={meta} t={useTable(meta, id)} />;
}
