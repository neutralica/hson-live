#!/bin/sh
set -eu
for pass in 1 2; do
  if [ "$pass" = 1 ]; then
    arms="baseline candidate"
    witnesses="deck deck-instrument 0 192 500 1000"
  else
    arms="candidate baseline"
    witnesses="1000 500 192 0 deck-instrument deck"
  fi
  for witness in $witnesses; do
    for arm in $arms; do
      node measure-browser.mjs "$PWD/$arm" "$witness" "$pass" all
    done
  done
done
