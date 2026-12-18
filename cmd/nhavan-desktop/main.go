// NhaVan Desktop: JSON-lines transport to the original Go Host.
// API credentials are read from stdin (never arguments or config files).
package main

import (
 "bufio"
 "context"
 "encoding/json"
 "fmt"
 "os"
 "strings"
 "sync"
 "time"

 "github.com/voocel/ainovel-cli/assets"
 "github.com/voocel/ainovel-cli/internal/bootstrap"
 "github.com/voocel/ainovel-cli/internal/domain"
 "github.com/voocel/ainovel-cli/internal/entry/startup"
 "github.com/voocel/ainovel-cli/internal/host"
 "github.com/voocel/ainovel-cli/internal/host/exp"
)

type command struct {
 ID int `json:"id"`
 Action string `json:"action"`
 Config bootstrap.Config `json:"config"`
 Directory string `json:"directory"`
 Text string `json:"text"`
 Review bool `json:"review"`
 Path string `json:"path"`
}
type output struct { mu sync.Mutex; enc *json.Encoder }
func (o *output) send(v any) { o.mu.Lock(); defer o.mu.Unlock(); _ = o.enc.Encode(v) }
func (o *output) reply(id int, v any, err error) {
 if err != nil { o.send(map[string]any{"type":"reply","id":id,"error":err.Error()}); return }
 o.send(map[string]any{"type":"reply","id":id,"value":v})
}
func main() {
 if len(os.Args)==2 && os.Args[1]=="--selftest" { fmt.Println("nhavan-desktop v0.1.0"); return }
 out:= &output{enc:json.NewEncoder(os.Stdout)}
 scanner:=bufio.NewScanner(os.Stdin); scanner.Buffer(make([]byte,65536), 4*1024*1024)
 if !scanner.Scan() {return}
 var init command
 if err:=json.Unmarshal(scanner.Bytes(),&init); err!=nil || init.Action!="init" || init.Directory=="" {
  out.reply(init.ID,nil,fmt.Errorf("Yêu cầu khởi tạo không hợp lệ")); return
 }
 cfg:=init.Config; cfg.OutputDir=init.Directory; cfg.Language="vi"; cfg.FillDefaults()
 bundle:=assets.LoadWithLanguage(cfg.NormalizedLanguage(),cfg.Style,assets.DefaultLoadOptions(cfg.OutputDir))
 h,err:=host.New(cfg,bundle)
 if err!=nil {out.reply(init.ID,nil,err);return}
 stop:=make(chan struct{})
 var wg sync.WaitGroup
 wg.Add(1)
 go func(){
  defer wg.Done()
  tick:=time.NewTicker(1200*time.Millisecond); defer tick.Stop()
  events,stream,done:=h.Events(),h.Stream(),h.Done()
  for {select {
  case <-stop:return
  case ev,ok:=<-events: if !ok {events=nil;continue}; out.send(map[string]any{"type":"event","event":ev})
  case delta,ok:=<-stream: if !ok {stream=nil;continue}; if delta==host.StreamClearSentinel {out.send(map[string]any{"type":"clear"})} else {out.send(map[string]any{"type":"stream","text":delta})}
  case _,ok:=<-done: if !ok {done=nil;continue}; out.send(map[string]any{"type":"snapshot","snapshot":h.Snapshot()})
  case <-tick.C: out.send(map[string]any{"type":"snapshot","snapshot":h.Snapshot()})
  }}
 }()
 defer func(){h.Close(); close(stop); wg.Wait()}()
 out.reply(init.ID,h.Snapshot(),nil)
 for scanner.Scan(){
  var c command
  if err:=json.Unmarshal(scanner.Bytes(),&c);err!=nil {out.reply(c.ID,nil,fmt.Errorf("Lệnh không hợp lệ"));continue}
  if c.Action=="close" { h.Abort();out.reply(c.ID,true,nil);return }
  var v any=true
  var err error
  switch c.Action {
  case "start":
   if h.Snapshot().IsRunning {err=fmt.Errorf("Đang sáng tác");break}
   var prompt string
   prompt,err=startup.PrepareQuick(strings.TrimSpace(c.Text))
   if err==nil {err=h.PrepareUserRules(prompt)}
   if err==nil {err=h.SetAdvanceMode(domain.ChapterAdvanceReview); if !c.Review {err=h.SetAdvanceMode(domain.ChapterAdvanceAuto)}}
   if err==nil {err=h.StartPrepared(prompt)}
  case "resume": v,err=h.Resume();if err==nil && v=="" {err=fmt.Errorf("Chưa có phiên sáng tác để phục hồi")}
  case "review": mode:=domain.ChapterAdvanceAuto; if c.Review {mode=domain.ChapterAdvanceReview};err=h.SetAdvanceMode(mode)
  case "next":err=h.AdvanceOneChapter()
  case "pause":v=h.Abort()
  case "steer":err=h.Steer(c.Text)
  case "sync":v,err=h.SyncChapterRevisions(context.Background())
  case "export":v,err=h.Export(context.Background(),exp.Options{OutPath:c.Path,Overwrite:true})
  case "snapshot":v=h.Snapshot()
  default:err=fmt.Errorf("Lệnh không được hỗ trợ")
  }
  out.reply(c.ID,v,err)
 }
}
