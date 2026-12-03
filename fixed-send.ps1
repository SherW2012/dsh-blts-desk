param([Parameter(Mandatory=$true)][ValidateSet('x','xhs')][string]$Platform,
      [Parameter(Mandatory=$true)][string]$Id,
      [Parameter(Mandatory=$true)][string]$TaskDirectory,
      [ValidateSet('Deliver','Collect','Inspect')][string]$Mode='Deliver',
      [int]$WaitSeconds=240)
. (Join-Path $PSScriptRoot 'ag-ui.ps1')
if($Id -notmatch '^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$'){throw 'Invalid job id'}
$map=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'writing-routes.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$channel=$map.$Platform
if(!$channel -or $channel.id -notmatch '^[0-9a-f-]{36}$'){throw 'Missing registered channel'}
$route='/c/'+$channel.id
$documentType='ControlType.Document'
function PathOf($element){
 $v=$null
 if(!$element -or !$element.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$v)){return ''}
 $u=$null
 if(![uri]::TryCreate($v.Current.Value,[UriKind]::Absolute,[ref]$u) -or !$u.IsLoopback){return ''}
 return $u.AbsolutePath
}
function CurrentDoc{All | Where-Object {$_.Current.ControlType.ProgrammaticName -eq $documentType -and (PathOf $_) -ceq $route}|Select-Object -First 1}
$visible=CurrentDoc
if(!$visible){
 $links=@(All|Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Hyperlink' -and (PathOf $_) -ceq $route})
 if(!$links){
   $pj=ExactName 'BLTS 写稿' 'Button'
   $ec=$null
   if($pj -and $pj.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$ec) -and $ec.Current.ExpandCollapseState -eq 'Collapsed'){$ec.Expand();Start-Sleep -Milliseconds 200}
   $links=@(All|Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Hyperlink' -and (PathOf $_) -ceq $route})
 }
 if(!$links){throw 'The bound conversation is not available in the Antigravity sidebar'}
 Act $links[0]
 for($i=0;$i -lt 24 -and !$visible;$i++){Start-Sleep -Milliseconds 180;$visible=CurrentDoc}
}
if(!$visible){throw 'Conversation id did not match the selected platform'}
$model=All | Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Button' -and $_.Current.Name -like 'Select model, current: Gemini*'}|Select-Object -First 1
if(!$model){throw 'The bound conversation does not have Gemini selected'}
$perm=All|Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Button' -and $_.Current.Name -like 'Agent permissions preset*'}|Select-Object -First 1
if($Mode -eq 'Inspect') { Write-Output ($Platform+' '+$route+' '+$perm.Current.Name);return }
$start='BLTSBEGIN-'+$Id;$end='BLTSEND-'+$Id
$pattern='(?ms)^\s*'+[regex]::Escape($start)+'[^\S\n]*\n(?<body>.+?)\n[^\S\n]*'+[regex]::Escape($end)+'[\t ]*(?=\n|$)'
function Decode($text) {
 if(!$text -or !$text.Contains($start) -or !$text.Contains($end)){return $null}
 $text=$text.Replace("`r`n","`n").Replace("`r","`n").Replace([string][char]0x200B,'').Replace([string][char]0xFFFC,'')
 $match=[regex]::Match($text,$pattern)
 if($match.Success){return $match.Groups['body'].Value.TrimEnd()}
 return $null
}
function Response($doc){
 $exact=All $doc | Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Text' -and $_.Current.Name.Contains($start)}
 foreach($node in $exact){$answer=Decode $node.Current.Name;if($answer){return $answer}}
 $tp=$null
 if($doc.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern,[ref]$tp)){return Decode ($tp.DocumentRange.GetText(-1))}
 return $null
}
function ComposerText($editor){
 $tp=$null
 if($editor.TryGetCurrentPattern([Windows.Automation.TextPattern]::Pattern,[ref]$tp)){
   $text=$tp.DocumentRange.GetText(-1).TrimEnd([char]13,[char]10)
   if($text -ceq $editor.Current.Name -and !(EditValue $editor) -and $editor.FindAll([Windows.Automation.TreeScope]::Children,$any).Count -eq 0){return ''}
   return $text
 }
 return $editor.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
}
if($Mode -eq 'Deliver'){
 $message=[IO.File]::ReadAllText((Join-Path $TaskDirectory 'request.txt'),[Text.Encoding]::UTF8)
 if(!$message.Contains($Id) -or $message.Contains("`n") -or $message.Contains("`r")){throw 'Invalid single-message payload'}
 $edit=MessageBoxEl
 if(!$edit){throw 'Composer unavailable'}
 $typed=ComposerText $edit
 if($typed -and (!$typed.Contains($Id) -or !$message.StartsWith($typed,[StringComparison]::Ordinal))){throw 'Composer contains another draft'}
 if(ExactName 'Cancel (Ctrl+D)' 'Button'){throw 'The target conversation is still working'}
 if(!$visible.Current.Name.Contains('BLTS 写稿')){throw 'Selected conversation project is not BLTS'}
 Foreground
 $edit.SetFocus()
 if(!$edit.Current.HasKeyboardFocus){Tap $edit;$edit.SetFocus()}
 if(!$edit.Current.HasKeyboardFocus){throw 'Composer not focused'}
 while($typed.Length -lt $message.Length){
   if(!$edit.Current.HasKeyboardFocus -or [AGDesktop]::Foreground() -ne $ag.Id){throw 'Focus changed before submission'}
   $count=[Math]::Min(256,$message.Length-$typed.Length)
   if([char]::IsHighSurrogate($message[$typed.Length+$count-1])){$count--}
   $next=$message.Substring(0,$typed.Length+$count)
   [AGDesktop]::InputText($message.Substring($typed.Length,$count),$ag.Id)
   for($attempt=0;$attempt -lt 50;$attempt++){
     Start-Sleep -Milliseconds 80
     if([string]::Equals((ComposerText $edit),$next,[StringComparison]::Ordinal)){break}
   }
   $typed=ComposerText $edit
   if(![string]::Equals($typed,$next,[StringComparison]::Ordinal)){throw 'Composer did not retain the complete text segment; nothing sent'}
 }
 if(![string]::Equals((ComposerText $edit),$message,[StringComparison]::Ordinal) -or !(CurrentDoc) -or !$edit.Current.HasKeyboardFocus){throw 'Exact text, focus or conversation verification failed; nothing sent'}
 Write-Output 'SUBMITTING';[Console]::Out.Flush()
 [AGDesktop]::Keypress(13,$ag.Id)
 for($i=0;$i -lt 40;$i++){
   Start-Sleep -Milliseconds 200
   $doc=CurrentDoc
   if(!$doc){throw 'Switched away after submitting; collect later'}
   $current=MessageBoxEl
   if($current -and !(EditValue $current) -and (All $doc|Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Text' -and $_.Current.Name.Contains($Id)}|Select-Object -First 1)){Write-Output 'SUBMITTED';[Console]::Out.Flush();break}
 }
}
$deadline=[DateTime]::UtcNow.AddSeconds($WaitSeconds)
do{
 $doc=CurrentDoc
 if(!$doc){throw 'Conversation changed; collect the response later'}
 $body=Response $doc
 if($body){
   $out=Join-Path $TaskDirectory 'response.txt'
   [IO.File]::WriteAllText($out,$body,[Text.UTF8Encoding]::new($false))
   Write-Output 'RECEIVED';return
 }
 if((All $doc|Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.RadioButton' -and $_.Current.Name -like '*allow this time*' -and $_.Current.IsEnabled}|Select-Object -First 1)){throw 'Antigravity is awaiting a permission decision'}
 Start-Sleep -Milliseconds 1000
}while([DateTime]::UtcNow -lt $deadline)
throw 'No complete response with this job id yet; collect again without resending'
