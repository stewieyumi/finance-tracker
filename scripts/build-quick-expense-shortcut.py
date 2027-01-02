import plistlib,uuid
from pathlib import Path
import argparse
parser=argparse.ArgumentParser(description='Build the public Apple Shortcut template; sign on macOS before distributing.')
parser.add_argument('--output',default='/tmp/Finance Tracker Quick Expense.unsigned.wflow')
out=Path(parser.parse_args().output)
actions=[]
def action(identifier, **p):
 uid=str(uuid.uuid4()).upper();p['UUID']=uid;actions.append({'WFWorkflowActionIdentifier':'is.workflow.actions.'+identifier,'WFWorkflowActionParameters':p});return uid
def ref(uid,name):return {'Value':{'OutputUUID':uid,'OutputName':name,'Type':'ActionOutput'},'WFSerializationType':'WFTextTokenAttachment'}
def text(parts):
 value='';attachments={}
 for part in parts:
  if isinstance(part,dict):attachments['{'+str(len(value))+', 1}']=part['Value'];value+='\ufffc'
  else:value+=part
 return {'Value':{'string':value,'attachmentsByRange':attachments},'WFSerializationType':'WFTextTokenString'}
def dictionary(items):
 return {'Value':{'WFDictionaryFieldValueItems':[{'WFItemType':0,'WFKey':text([k]),'WFValue':v if isinstance(v,dict) and v.get('WFSerializationType')=='WFTextTokenString' else text([v])} for k,v in items.items()]},'WFSerializationType':'WFDictionaryFieldValue'}
key=action('gettext',WFTextActionText='PASTE_YOUR_PRIVATE_CONNECTION_KEY')
url=action('url',WFURLActionURL='https://finance-tracker-one-rust.vercel.app/api/quick-expense')
mode_items=action('list',WFItems=['Expense','Transfer','Add Money'])
mode_choice=action('choosefromlist',WFInput=ref(mode_items,'List'),WFChooseFromListActionPrompt='Finance Tracker — Choose action',WFChooseFromListActionSelectMultiple=False)
wallet_response=action('downloadurl',WFURL=text([ref(url,'URL')]),WFHTTPMethod='POST',WFHTTPBodyType='JSON',WFHTTPHeaders=dictionary({'Authorization':text(['Bearer ',ref(key,'Text')]),'Content-Type':'application/json'}),WFJSONValues=dictionary({'action':'wallets'}))
wallet_error=action('getvalueforkey',WFInput=ref(wallet_response,'Contents of URL'),WFDictionaryKey='message',WFGetDictionaryValueType='Value')
guard=str(uuid.uuid4()).upper()
action('conditional',WFInput={'Type':'Variable','Variable':ref(wallet_error,'Dictionary Value')},WFCondition=100,WFControlFlowMode=0,GroupingIdentifier=guard)
action('showresult',Text=text([ref(wallet_error,'Dictionary Value')]))
action('exit')
action('conditional',WFControlFlowMode=2,GroupingIdentifier=guard)
wallet_choices=action('getvalueforkey',WFInput=ref(wallet_response,'Contents of URL'),WFDictionaryKey='walletChoices',WFGetDictionaryValueType='Value')
wallet_labels=action('getvalueforkey',WFInput=ref(wallet_choices,'Dictionary Value'),WFGetDictionaryValueType='All Keys')
random1=action('number.random',WFRandomNumberMinimum=10000000,WFRandomNumberMaximum=99999999)
random2=action('number.random',WFRandomNumberMinimum=100000000000,WFRandomNumberMaximum=999999999999)
seed=action('gettext',WFTextActionText=text([ref(random1,'Random Number'),'-',ref(random2,'Random Number')]))
request=action('hash',WFInput=ref(seed,'Text'),WFHashType='SHA256')
now=action('date',WFDateActionMode='Current Date')
day=action('format.date',WFDate=text([ref(now,'Date')]),WFDateFormatStyle='Custom',WFDateFormat='yyyy-MM-dd')

def check_response(result_uid, fallback_text):
 success=action('getvalueforkey',WFInput=ref(result_uid,'Contents of URL'),WFDictionaryKey='success',WFGetDictionaryValueType='Value')
 success_number=action('number',WFNumberActionNumber=ref(success,'Dictionary Value'))
 saved=str(uuid.uuid4()).upper()
 action('conditional',WFInput={'Type':'Variable','Variable':ref(success_number,'Number')},WFCondition=4,WFNumberValue='1',WFControlFlowMode=0,GroupingIdentifier=saved)
 action('exit')
 action('conditional',WFControlFlowMode=2,GroupingIdentifier=saved)
 message=action('getvalueforkey',WFInput=ref(result_uid,'Contents of URL'),WFDictionaryKey='message',WFGetDictionaryValueType='Value')
 has_message=str(uuid.uuid4()).upper()
 action('conditional',WFInput={'Type':'Variable','Variable':ref(message,'Dictionary Value')},WFCondition=100,WFControlFlowMode=0,GroupingIdentifier=has_message)
 action('showresult',Text=text([ref(message,'Dictionary Value')]))
 action('exit')
 action('conditional',WFControlFlowMode=2,GroupingIdentifier=has_message)
 action('showresult',Text=fallback_text)
 action('exit')

# Branch 1: Expense
is_expense=str(uuid.uuid4()).upper()
action('conditional',WFInput={'Type':'Variable','Variable':ref(mode_choice,'Chosen Item')},WFCondition=4,WFConditionalActionString='Expense',WFControlFlowMode=0,GroupingIdentifier=is_expense)
amount=action('ask',WFInputType='Number',WFAskActionPrompt='Expense amount (PHP)',WFAskActionAllowsDecimalNumbers=True,WFAskActionAllowsNegativeNumbers=False)
items=action('list',WFItems=['Food & Dining','Transport','Utilities','Laundry & Home','Shopping','Other'])
category=action('choosefromlist',WFInput=ref(items,'List'),WFChooseFromListActionPrompt='Expense category',WFChooseFromListActionSelectMultiple=False)
merchant=action('ask',WFInputType='Text',WFAskActionPrompt='Merchant / purchase name')
wallet_choice=action('choosefromlist',WFInput=ref(wallet_labels,'Dictionary Value'),WFChooseFromListActionPrompt='Payment wallet',WFChooseFromListActionSelectMultiple=False)
wallet_id=action('getvalueforkey',WFInput=ref(wallet_choices,'Dictionary Value'),WFDictionaryKey=text([ref(wallet_choice,'Chosen Item')]),WFGetDictionaryValueType='Value')
expense_res=action('downloadurl',WFURL=text([ref(url,'URL')]),WFHTTPMethod='POST',WFHTTPBodyType='JSON',WFHTTPHeaders=dictionary({'Authorization':text(['Bearer ',ref(key,'Text')]),'Content-Type':'application/json'}),WFJSONValues=dictionary({'action':'expense','requestId':ref(request,'Hash'),'amount':ref(amount,'Ask for Input'),'category':ref(category,'Chosen Item'),'merchant':ref(merchant,'Ask for Input'),'date':ref(day,'Formatted Date'),'walletId':ref(wallet_id,'Dictionary Value')}))
check_response(expense_res,'Save status unknown. Check History before starting a new expense.')
action('conditional',WFControlFlowMode=2,GroupingIdentifier=is_expense)

# Branch 2: Transfer
is_transfer=str(uuid.uuid4()).upper()
action('conditional',WFInput={'Type':'Variable','Variable':ref(mode_choice,'Chosen Item')},WFCondition=4,WFConditionalActionString='Transfer',WFControlFlowMode=0,GroupingIdentifier=is_transfer)
tx_amount=action('ask',WFInputType='Number',WFAskActionPrompt='Transfer amount (PHP)',WFAskActionAllowsDecimalNumbers=True,WFAskActionAllowsNegativeNumbers=False)
from_choice=action('choosefromlist',WFInput=ref(wallet_labels,'Dictionary Value'),WFChooseFromListActionPrompt='Transfer FROM wallet',WFChooseFromListActionSelectMultiple=False)
from_id=action('getvalueforkey',WFInput=ref(wallet_choices,'Dictionary Value'),WFDictionaryKey=text([ref(from_choice,'Chosen Item')]),WFGetDictionaryValueType='Value')
to_choice=action('choosefromlist',WFInput=ref(wallet_labels,'Dictionary Value'),WFChooseFromListActionPrompt='Transfer TO wallet',WFChooseFromListActionSelectMultiple=False)
to_id=action('getvalueforkey',WFInput=ref(wallet_choices,'Dictionary Value'),WFDictionaryKey=text([ref(to_choice,'Chosen Item')]),WFGetDictionaryValueType='Value')
tx_fee=action('ask',WFInputType='Number',WFAskActionPrompt='Transfer fee (PHP, 0 if none)',WFAskActionDefaultAnswerNumber='0',WFAskActionAllowsDecimalNumbers=True,WFAskActionAllowsNegativeNumbers=False)
tx_res=action('downloadurl',WFURL=text([ref(url,'URL')]),WFHTTPMethod='POST',WFHTTPBodyType='JSON',WFHTTPHeaders=dictionary({'Authorization':text(['Bearer ',ref(key,'Text')]),'Content-Type':'application/json'}),WFJSONValues=dictionary({'action':'transfer','requestId':ref(request,'Hash'),'amount':ref(tx_amount,'Ask for Input'),'fromWalletId':ref(from_id,'Dictionary Value'),'toWalletId':ref(to_id,'Dictionary Value'),'transferFee':ref(tx_fee,'Ask for Input'),'date':ref(day,'Formatted Date')}))
check_response(tx_res,'Save status unknown. Check History before retrying this transfer.')
action('conditional',WFControlFlowMode=2,GroupingIdentifier=is_transfer)

# Branch 3: Add Money
is_income=str(uuid.uuid4()).upper()
action('conditional',WFInput={'Type':'Variable','Variable':ref(mode_choice,'Chosen Item')},WFCondition=4,WFConditionalActionString='Add Money',WFControlFlowMode=0,GroupingIdentifier=is_income)
inc_amount=action('ask',WFInputType='Number',WFAskActionPrompt='Amount to add (PHP)',WFAskActionAllowsDecimalNumbers=True,WFAskActionAllowsNegativeNumbers=False)
inc_choice=action('choosefromlist',WFInput=ref(wallet_labels,'Dictionary Value'),WFChooseFromListActionPrompt='Add money to wallet',WFChooseFromListActionSelectMultiple=False)
inc_id=action('getvalueforkey',WFInput=ref(wallet_choices,'Dictionary Value'),WFDictionaryKey=text([ref(inc_choice,'Chosen Item')]),WFGetDictionaryValueType='Value')
inc_note=action('ask',WFInputType='Text',WFAskActionPrompt='Note / source (optional)',WFAskActionDefaultAnswer='Quick Add Money')
inc_res=action('downloadurl',WFURL=text([ref(url,'URL')]),WFHTTPMethod='POST',WFHTTPBodyType='JSON',WFHTTPHeaders=dictionary({'Authorization':text(['Bearer ',ref(key,'Text')]),'Content-Type':'application/json'}),WFJSONValues=dictionary({'action':'income','requestId':ref(request,'Hash'),'amount':ref(inc_amount,'Ask for Input'),'walletId':ref(inc_id,'Dictionary Value'),'title':ref(inc_note,'Ask for Input'),'date':ref(day,'Formatted Date')}))
check_response(inc_res,'Save status unknown. Check History before adding money again.')
action('conditional',WFControlFlowMode=2,GroupingIdentifier=is_income)

workflow={'WFWorkflowName':'Finance Tracker Quick Actions','WFWorkflowActions':actions,'WFWorkflowClientVersion':'4046.0.2.2','WFWorkflowMinimumClientVersion':900,'WFWorkflowMinimumClientVersionString':'900','WFWorkflowIcon':{'WFWorkflowIconStartColor':4282601983,'WFWorkflowIconGlyphNumber':59511},'WFWorkflowTypes':[],'WFWorkflowInputContentItemClasses':[],'WFWorkflowImportQuestions':[{'ActionIndex':0,'Category':'Parameter','ParameterKey':'WFTextActionText','DefaultValue':'PASTE_YOUR_PRIVATE_CONNECTION_KEY','Text':'Paste the private connection key copied from Finance Tracker → Settings → General → Quick Actions. This key can record expenses, transfers, and added money on your authorized wallets. Never share your configured shortcut.'}]}
workflow.update({'WFWorkflowClientRelease':'3.0','WFWorkflowOutputContentItemClasses':[],'WFQuickActionSurfaces':[],'WFWorkflowHasOutput':False,'WFWorkflowNoInputBehavior':{'Name':'WFWorkflowNoInputBehaviorShowNothing','Parameters':{}}})
out.write_bytes(plistlib.dumps(workflow,fmt=plistlib.FMT_XML))
print(out)
