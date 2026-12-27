param(
	[string]$TitleLike = '',
	[string]$Out = '',
	[int]$Max = 500
)

Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$root = [System.Windows.Automation.AutomationElement]::RootElement
$wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
$result = New-Object System.Collections.ArrayList

foreach ($w in $wins) {
	$name = $w.Current.Name
	if (-not $name) { continue }
	if ($TitleLike -and ($name -notlike "*$TitleLike*")) { continue }
	$rect = $w.Current.BoundingRectangle
	$item = [ordered]@{
		name = $name
		className = $w.Current.ClassName
		pid = $w.Current.ProcessId
		rect = [ordered]@{ x = [int]$rect.X; y = [int]$rect.Y; width = [int]$rect.Width; height = [int]$rect.Height }
		elements = @()
	}
	try {
		$all = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
		$count = [Math]::Min($all.Count, $Max)
		$elements = New-Object System.Collections.ArrayList
		for ($i = 0; $i -lt $count; $i++) {
			$e = $all.Item($i)
			$n = $e.Current.Name
			if (-not $n) { continue }
			$ct = ($e.Current.ControlType.ProgrammaticName -replace '^ControlType\.', '')
			[void]$elements.Add([ordered]@{
				type = $ct
				name = $n
				className = $e.Current.ClassName
				enabled = [bool]$e.Current.IsEnabled
			})
		}
		$item.elements = @($elements.ToArray())
		$item['totalDescendants'] = $all.Count
	} catch {
		$item['error'] = $_.Exception.Message
	}
	[void]$result.Add($item)
}

$json = ConvertTo-Json -InputObject @($result.ToArray()) -Depth 8
if ($Out) {
	[System.IO.File]::WriteAllText($Out, $json, (New-Object System.Text.UTF8Encoding($false)))
} else {
	Write-Output $json
}
