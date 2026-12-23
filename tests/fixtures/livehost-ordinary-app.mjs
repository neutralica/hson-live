import { hsonLiveMap } from "hson-live/livemap";
import { hsonLiveHost } from "hson-live/livehost";

export function ordinaryApplication(locusPolicy, authorizeAction) {
  const locus = hsonLiveMap.locus.create({
    home: { document: '<html <head/> <body <h1 "Welcome"/> <form method="post" action="/mounted/confirm" <hson-part lib:at=controls/confirm/>/> <hson-part lib:at=controls/print/>/>/>', access: "shared" },
    news: { document: '<html <head/> <body <p "Latest news"/>/>/>', access: "shared" },
    withheld: { document: '<html <head/> <body "Withheld document"/>/>', access: "shared" },
    details: { json: { privateDetail: "unrelated Data" }, access: "shared" },
    controls: { parts: {
      confirm: {
        document: '<button hson:part id="confirm" type="submit" event:confirm "Confirm"/>',
        events: { confirm: "<hson:event on:click preventDefault {host:CONFIRM()}>" },
      },
      print: {
        document: '<a hson:part id="print" href="/mounted/print" event:preview "Printable page"/>',
        events: { preview: "<hson:event on:click once preventDefault stopImmediateProp str:argument_detail=\"preview-argument\" {local:PREVIEW_PRINT(<'detail' ^{argument_detail}>)}>" },
      },
    }, access: "shared" },
  }, locusPolicy);

  let confirmations = 0;
  function confirm(stage) {
    stage.doc.home.at([]).asElement().attrs.set("data-confirmed", String(++confirmations));
  }
  const app = hsonLiveHost.create({
    name: "ordinary-news",
    actions: { CONFIRM: {
      target: "host", authority: "locus", authorize: authorizeAction,
      handler({ stage }) { confirm(stage); },
    } },
  });
  app.bind(locus);
  app.GET("/mounted/live", locus.doc.must("home"));
  app.GET("/mounted/print", locus.doc.must("home").render);
  app.GET("/mounted/workspace", (_request, ctx) => locus.doc.must(ctx.principal.id === "editor" ? "home" : "news"));
  app.GET("/mounted/today", async () => locus.doc.must("news"));
  app.GET("/mounted/withheld", locus.doc.must("withheld"));
  app.POST("/mounted/confirm", async (request) => {
    await locus.stage(confirm);
    return Response.redirect(new URL("/mounted/print", request.url), 303);
  });
  return { app, locus };
}
