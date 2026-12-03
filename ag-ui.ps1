$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AGDesktop {
 [StructLayout(LayoutKind.Sequential)] struct Input {public uint type;public Union data;}
 [StructLayout(LayoutKind.Explicit)] struct Union {[FieldOffset(0)] public Key key;[FieldOffset(0)] public Mouse mouse;}
 [StructLayout(LayoutKind.Sequential)] struct Key {public ushort vk,scan;public uint flags,time;public UIntPtr extra;}
 [StructLayout(LayoutKind.Sequential)] struct Mouse {public int x,y;public uint data,flags,time;public UIntPtr extra;}
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
 [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
 [DllImport("user32.dll")] static extern bool AttachThreadInput(uint one,uint two,bool link);
 [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
 [DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int n);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
 [DllImport("user32.dll")] static extern uint SendInput(uint count,Input[] keys,int size);
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] private static extern void mouse_event(uint f,uint dx,uint dy,uint data,UIntPtr extra);
 public static uint Foreground(){uint pid;GetWindowThreadProcessId(GetForegroundWindow(),out pid);return pid;}
 public static void Activate(IntPtr target){
   uint pid;uint other=GetWindowThreadProcessId(GetForegroundWindow(),out pid),mine=GetCurrentThreadId();
   bool attached=other!=0 && mine!=other && AttachThreadInput(mine,other,true);
   try{BringWindowToTop(target);SetForegroundWindow(target);}
   finally{if(attached)AttachThreadInput(mine,other,false);}
 }
 public static void Click(uint pid){if(Foreground()!=pid)throw new Exception("Different foreground window");mouse_event(2,0,0,0,UIntPtr.Zero);mouse_event(4,0,0,0,UIntPtr.Zero);}
 public static void InputText(string s,uint pid){if(Foreground()!=pid)throw new Exception("Different foreground window");var keys=new Input[s.Length*2];for(int i=0;i<keys.Length;i++){keys[i].type=1;keys[i].data.key.scan=s[i/2];keys[i].data.key.flags=(uint)(4+2*(i%2));}if(SendInput((uint)keys.Length,keys,Marshal.SizeOf(typeof(Input)))!=keys.Length)throw new Exception("Incomplete Unicode input");}
 public static void Keypress(ushort key,uint pid){if(Foreground()!=pid)throw new Exception("Different foreground window");var ks=new Input[2];ks[0].type=ks[1].type=1;ks[0].data.key.vk=ks[1].data.key.vk=key;ks[1].data.key.flags=2;SendInput(2,ks,Marshal.SizeOf(typeof(Input)));}
}
'@
[void][AGDesktop]::SetProcessDPIAware()
$ag=Get-Process -Name Antigravity|Where-Object {$_.MainWindowHandle -ne [IntPtr]::Zero}|Select-Object -First 1
if(!$ag){throw 'Antigravity is closed'}
$root=[Windows.Automation.AutomationElement]::FromHandle($ag.MainWindowHandle)
$any=[Windows.Automation.Condition]::TrueCondition
function All($scope=$root){$scope.FindAll([Windows.Automation.TreeScope]::Descendants,$any)}
function ExactName($name,$type){All | Where-Object {$_.Current.Name -ceq $name -and $_.Current.ControlType.ProgrammaticName -eq ('ControlType.'+$type)}|Select-Object -First 1}
function Foreground {
 if([AGDesktop]::IsIconic($ag.MainWindowHandle)){[void][AGDesktop]::ShowWindowAsync($ag.MainWindowHandle,9)}
 for($i=0;$i -lt 12 -and [AGDesktop]::Foreground() -ne $ag.Id;$i++){
   [AGDesktop]::Activate($ag.MainWindowHandle);Start-Sleep -Milliseconds 160
 }
 if([AGDesktop]::Foreground() -ne $ag.Id){throw 'Cannot focus Antigravity'}
}
function Tap($e){
 if(!$e -or !$e.Current.IsEnabled){throw 'Missing or disabled target control'}
 Foreground
 $scroll=$null;if($e.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){try{$scroll.ScrollIntoView()}catch{}}
 $bounds=$e.Current.BoundingRectangle
 if($bounds.IsEmpty){throw 'Target has no bounds'}
 $pt=[Windows.Point]::new($bounds.Left+[math]::Min(68,$bounds.Width/2),$bounds.Top+$bounds.Height/2)
 $hit=[Windows.Automation.AutomationElement]::FromPoint($pt)
 $ok=$false
 for($n=0;$hit -and $n -lt 14;$n++){
   if([Windows.Automation.Automation]::Compare($hit,$e)){$ok=$true;break}
   $hit=[Windows.Automation.TreeWalker]::RawViewWalker.GetParent($hit)
 }
 if(!$ok){throw ('Different control at expected click location: '+$e.Current.Name)}
 [void][AGDesktop]::SetCursorPos([int]$pt.X,[int]$pt.Y)
 [AGDesktop]::Click($ag.Id);Start-Sleep -Milliseconds 350
}
function EditValue($e){$e.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value.Trim()}
function MessageBoxEl{All|Where-Object {$_.Current.Name -eq 'Message input' -and $_.Current.ControlType.ProgrammaticName -in @('ControlType.Edit','ControlType.ComboBox')}|Select-Object -First 1}
function CurrentConversation {All|Where-Object {$_.Current.ControlType.ProgrammaticName -eq 'ControlType.Button' -and $_.Current.Name -like 'Conversation: *'}|Select-Object -First 1}
function Act($e){
 if(!$e -or !$e.Current.IsEnabled){throw 'Missing or disabled Antigravity action'}
 $pat=$null
 if($e.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$pat)){$pat.Invoke()}
 elseif($e.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern,[ref]$pat)){$pat.Select()}
 elseif($e.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$pat)){if($pat.Current.ExpandCollapseState -ne 'Expanded'){$pat.Expand()}}
 else{Tap $e}
 Start-Sleep -Milliseconds 350
}
